<?php

namespace Tests\Feature;

use App\Mail\PasswordResetOtpMail;
use App\Models\PasswordResetOtp;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class PasswordResetOtpTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_send_otp_returns_generic_ok_for_unknown_email_without_sending_mail(): void
    {
        Mail::fake();

        $this->postJson('/api/forgot-password', [
            'email' => 'unknown@example.com',
        ])->assertOk();

        Mail::assertNothingSent();
    }

    public function test_full_three_step_otp_reset_password_flow(): void
    {
        Mail::fake();
        $sentOtp = null;

        $this->postJson('/api/forgot-password', [
            'email' => 'Ammane2026@gmail.com',
        ])->assertOk();

        Mail::assertSent(PasswordResetOtpMail::class, function (PasswordResetOtpMail $mail) use (&$sentOtp) {
            $sentOtp = $mail->otp;

            return $mail->hasTo('ammane2026@gmail.com') && strlen($mail->otp) === 6;
        });

        $verify = $this->postJson('/api/forgot-password/verify', [
            'email' => 'ammane2026@gmail.com',
            'otp' => $sentOtp,
        ])->assertOk();

        $resetToken = $verify->json('reset_token');
        $this->assertNotEmpty($resetToken);

        $this->postJson('/api/reset-password', [
            'email' => 'ammane2026@gmail.com',
            'reset_token' => $resetToken,
            'password' => 'Password',
            'password_confirmation' => 'Password',
        ])->assertUnprocessable();

        $this->postJson('/api/reset-password', [
            'email' => 'ammane2026@gmail.com',
            'reset_token' => $resetToken,
            'password' => 'BrandNewPass123!',
            'password_confirmation' => 'BrandNewPass123!',
        ])->assertOk();

        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $this->assertTrue(Hash::check('BrandNewPass123!', $manager->password));
        $this->assertFalse($manager->must_change_password);

        // Token cannot be reused
        $this->postJson('/api/reset-password', [
            'email' => 'ammane2026@gmail.com',
            'reset_token' => $resetToken,
            'password' => 'AnotherPass123!',
            'password_confirmation' => 'AnotherPass123!',
        ])->assertUnprocessable();
    }

    public function test_otp_locks_out_after_five_invalid_attempts(): void
    {
        Mail::fake();
        $sentOtp = null;

        $this->postJson('/api/forgot-password', [
            'email' => 'ammane2026@gmail.com',
        ])->assertOk();

        Mail::assertSent(PasswordResetOtpMail::class, function (PasswordResetOtpMail $mail) use (&$sentOtp) {
            $sentOtp = $mail->otp;

            return true;
        });

        $wrongOtp = $sentOtp === '000000' ? '999999' : '000000';

        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/forgot-password/verify', [
                'email' => 'ammane2026@gmail.com',
                'otp' => $wrongOtp,
            ])->assertUnprocessable();
        }

        // Even the real OTP is now rejected because the record is locked/used
        $this->postJson('/api/forgot-password/verify', [
            'email' => 'ammane2026@gmail.com',
            'otp' => $sentOtp,
        ])->assertUnprocessable();
    }

    public function test_expired_otp_is_rejected(): void
    {
        Mail::fake();
        $sentOtp = null;

        $this->postJson('/api/forgot-password', [
            'email' => 'ammane2026@gmail.com',
        ])->assertOk();

        Mail::assertSent(PasswordResetOtpMail::class, function (PasswordResetOtpMail $mail) use (&$sentOtp) {
            $sentOtp = $mail->otp;

            return true;
        });

        PasswordResetOtp::where('email', 'ammane2026@gmail.com')->update([
            'expires_at' => now()->subMinute(),
        ]);

        $this->postJson('/api/forgot-password/verify', [
            'email' => 'ammane2026@gmail.com',
            'otp' => $sentOtp,
        ])->assertUnprocessable();
    }
}
