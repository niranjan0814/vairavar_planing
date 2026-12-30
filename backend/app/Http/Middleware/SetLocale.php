<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SetLocale
{
    private const SUPPORTED = ['fr', 'en'];

    public function handle(Request $request, Closure $next): Response
    {
        $locale = null;

        // 1. Authenticated user's persisted DB preference
        $user = $request->user();
        if ($user && in_array($user->locale, self::SUPPORTED, true)) {
            $locale = $user->locale;
        }

        // 2. Explicit X-Locale header (used for unauthenticated flows & live toggles)
        if (! $locale) {
            $header = strtolower(trim((string) $request->header('X-Locale', '')));
            if (in_array($header, self::SUPPORTED, true)) {
                $locale = $header;
            }
        }

        // 3. Query param fallback (?locale=fr|en)
        if (! $locale) {
            $query = strtolower(trim((string) $request->query('locale', '')));
            if (in_array($query, self::SUPPORTED, true)) {
                $locale = $query;
            }
        }

        if ($locale) {
            app()->setLocale($locale);
        }

        return $next($request);
    }
}
