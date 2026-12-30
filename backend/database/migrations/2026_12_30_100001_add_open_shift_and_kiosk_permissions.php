<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $now = now();

        $newPermissions = [
            [
                'name' => 'open_shifts.manage',
                'group' => 'shifts',
                'label' => 'Manage Open Shifts',
            ],
            [
                'name' => 'open_shifts.claim',
                'group' => 'shifts',
                'label' => 'Claim Open Shifts',
            ],
            [
                'name' => 'kiosk.access',
                'group' => 'qr',
                'label' => 'Access Counter Kiosk',
            ],
        ];

        foreach ($newPermissions as $perm) {
            DB::table('permissions')->updateOrInsert(
                ['name' => $perm['name']],
                [
                    'group' => $perm['group'],
                    'label' => $perm['label'],
                    'updated_at' => $now,
                    'created_at' => $now,
                ]
            );
        }

        // Attach kiosk.access to super_admin & manager (they actively use the counter kiosk)
        $kioskPermId = DB::table('permissions')->where('name', 'kiosk.access')->value('id');
        if ($kioskPermId) {
            $roleIds = DB::table('roles')->whereIn('name', ['super_admin', 'manager'])->pluck('id');
            foreach ($roleIds as $roleId) {
                DB::table('role_permission')->updateOrInsert(
                    ['role_id' => $roleId, 'permission_id' => $kioskPermId],
                    []
                );
            }
        }

        // Ensure qr.display is OFF by default for all roles (can be toggled ON in Roles & Permissions)
        $qrPermId = DB::table('permissions')->where('name', 'qr.display')->value('id');
        if ($qrPermId) {
            DB::table('role_permission')->where('permission_id', $qrPermId)->delete();
        }
    }

    public function down(): void
    {
        // Keep permissions safe on rollback; only detach kiosk.access
        $kioskPermId = DB::table('permissions')->where('name', 'kiosk.access')->value('id');
        if ($kioskPermId) {
            DB::table('role_permission')->where('permission_id', $kioskPermId)->delete();
        }
    }
};
