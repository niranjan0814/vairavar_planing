<?php

namespace App\Services;

use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class DeletionGuardService
{
    /**
     * Check dependency counts before deleting an entity.
     * Returns a 422 JsonResponse explaining exactly where the entity is used,
     * or null when deletion is safe.
     *
     * @param  array<string, int>  $dependencies
     */
    public function check(string $entityLabel, array $dependencies): ?JsonResponse
    {
        $used = array_filter($dependencies, fn (int $count) => $count > 0);

        if (empty($used)) {
            return null;
        }

        $parts = [];
        foreach ($used as $label => $count) {
            $parts[] = "{$count} {$label}";
        }

        $summary = implode(', ', $parts);

        return response()->json([
            'message' => "Cannot delete {$entityLabel}: currently used by {$summary}.",
            'dependencies' => $used,
        ], Response::HTTP_UNPROCESSABLE_ENTITY);
    }
}
