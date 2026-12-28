<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Mail\PasswordResetOtpMail;
use App\Models\AuditLog;
use App\Models\PasswordResetOtp;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Symfony\Component\HttpFoundation\Response;

class PasswordResetOtpController extends Controller
{
    private const OTP_TTL_MINUTES = 15;

    private const MAX_ATTEMPTS = 5;

    public function sendOtp(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email'],
        ]);

        $email = mb_strtolower(trim($validated['email']));
        $user = User::where('email', $email)->where('is_active', true)->first();

        if ($user) {
            // Expire any previous unused OTPs for this email
            PasswordResetOtp::where('email', $email)
                ->whereNull('used_at')
                ->update(['used_at' => now()]);

            $otp = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);

            PasswordResetOtp::create([
                'email' => $email,
                'otp_hash' => Hash::make($otp),
                'attempts' => 0,
                'expires_at' => now()->addMinutes(self::OTP_TTL_MINUTES),
            ]);

            Mail::to($user->email)->send(new PasswordResetOtpMail($otp, self::OTP_TTL_MINUTES));
        }

        // Always return generic response to prevent email enumeration
        return response()->json([
            'message' => 'If an active account matches that email, a 6-digit verification code has been sent.',
        ]);
    }

    public function verifyOtp(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email'],
            'otp' => ['required', 'string', 'digits:6'],
        ]);

        $email = mb_strtolower(trim($validated['email']));

        $record = PasswordResetOtp::where('email', $email)
            ->whereNull('used_at')
            ->whereNull('verified_at')
            ->latest('id')
            ->first();

        if (! $record || $record->isExpired()) {
            return response()->json([
                'message' => 'Invalid or expired verification code.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if ($record->attempts >= self::MAX_ATTEMPTS) {
            $record->update(['used_at' => now()]);

            return response()->json([
                'message' => 'Too many invalid attempts. Please request a new code.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (! Hash::check($validated['otp'], $record->otp_hash)) {
            $record->increment('attempts');

            if ($record->attempts >= self::MAX_ATTEMPTS) {
                $record->update(['used_at' => now()]);

                return response()->json([
                    'message' => 'Too many invalid attempts. Please request a new code.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            return response()->json([
                'message' => 'Invalid verification code.',
                'attempts_remaining' => self::MAX_ATTEMPTS - $record->attempts,
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $resetToken = Str::random(64);

        $record->update([
            'verified_at' => now(),
            'reset_token_hash' => hash('sha256', $resetToken),
        ]);

        return response()->json([
            'message' => 'Verification code confirmed.',
            'reset_token' => $resetToken,
        ]);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email'],
            'reset_token' => ['required', 'string'],
            'password' => [
                'required',
                'string',
                'confirmed',
                Password::min(8)->mixedCase()->numbers()->symbols(),
            ],
        ]);

        $email = mb_strtolower(trim($validated['email']));
        $tokenHash = hash('sha256', $validated['reset_token']);

        $record = PasswordResetOtp::where('email', $email)
            ->where('reset_token_hash', $tokenHash)
            ->whereNotNull('verified_at')
            ->whereNull('used_at')
            ->first();

        if (! $record || $record->isExpired()) {
            return response()->json([
                'message' => 'Invalid or expired reset token.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user = User::where('email', $email)->where('is_active', true)->first();

        if (! $user) {
            return response()->json([
                'message' => 'Invalid or expired reset token.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        DB::transaction(function () use ($user, $record, $validated, $request): void {
            $user->forceFill([
                'password' => $validated['password'],
                'must_change_password' => false,
                'password_changed_at' => now(),
            ])->save();

            $record->update(['used_at' => now()]);

            // Revoke existing sessions and personal access tokens
            if (Schema::hasTable('sessions')) {
                DB::table('sessions')->where('user_id', $user->id)->delete();
            }
            $user->tokens()->delete();

            AuditLog::create([
                'shop_id' => $user->shop_id,
                'user_id' => $user->id,
                'entity_type' => 'user',
                'entity_id' => $user->id,
                'action' => 'password_reset_otp',
                'ip_address' => $request->ip(),
            ]);
        });

        return response()->json([
            'message' => 'Password has been reset successfully. Please sign in with your new password.',
        ]);
    }
}
