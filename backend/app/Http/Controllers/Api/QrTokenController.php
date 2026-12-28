<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\QrToken;
use App\Models\Shop;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class QrTokenController extends Controller
{
    public function current(Request $request): JsonResponse
    {
        $actor = $request->user();
        $shopId = $actor->isSuperAdmin()
            ? $request->integer('shop_id')
            : $actor->shop_id;

        if (! $shopId) {
            return response()->json([
                'message' => 'A shop_id is required to generate a QR code.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $shop = Shop::findOrFail($shopId);
        $rotationSeconds = max(15, (int) ($shop->qr_rotation_seconds ?: 30));

        // Clean up expired tokens for this shop
        QrToken::where('shop_id', $shop->id)
            ->where('expires_at', '<=', now())
            ->delete();

        $rawToken = Str::random(32);
        $expiresAt = now()->addSeconds($rotationSeconds);

        QrToken::create([
            'shop_id' => $shop->id,
            'token_hash' => hash('sha256', $rawToken),
            'expires_at' => $expiresAt,
        ]);

        return response()->json([
            'token' => $rawToken,
            'expires_at' => $expiresAt->utc()->toISOString(),
            'rotation_seconds' => $rotationSeconds,
            'shop' => [
                'id' => $shop->id,
                'name' => $shop->name,
                'timezone' => $shop->timezone,
            ],
        ]);
    }
}
