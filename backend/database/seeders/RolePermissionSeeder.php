<?php

namespace Database\Seeders;

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Seeder;

class RolePermissionSeeder extends Seeder
{
    public function run(): void
    {
        $permissions = [
            // Restaurants
            ['name' => 'restaurant.view', 'group' => 'restaurant', 'label' => 'View Restaurants'],
            ['name' => 'restaurant.create', 'group' => 'restaurant', 'label' => 'Create Restaurants'],
            ['name' => 'restaurant.edit', 'group' => 'restaurant', 'label' => 'Edit Restaurants'],
            ['name' => 'restaurant.status', 'group' => 'restaurant', 'label' => 'Suspend / Activate Restaurants'],
            ['name' => 'restaurant.delete', 'group' => 'restaurant', 'label' => 'Delete Restaurants'],

            // Roles & Permissions
            ['name' => 'roles.view', 'group' => 'roles', 'label' => 'View Roles & Permissions'],
            ['name' => 'roles.create', 'group' => 'roles', 'label' => 'Create Roles'],
            ['name' => 'roles.edit', 'group' => 'roles', 'label' => 'Edit Roles & Permissions'],
            ['name' => 'roles.delete', 'group' => 'roles', 'label' => 'Delete Roles'],

            // Users
            ['name' => 'users.view', 'group' => 'users', 'label' => 'View Users'],
            ['name' => 'users.create', 'group' => 'users', 'label' => 'Create Users'],
            ['name' => 'users.edit', 'group' => 'users', 'label' => 'Edit Users'],
            ['name' => 'users.status', 'group' => 'users', 'label' => 'Enable / Disable Users'],
            ['name' => 'users.delete', 'group' => 'users', 'label' => 'Delete Users'],

            // Shifts
            ['name' => 'shifts.view', 'group' => 'shifts', 'label' => 'View All Shifts'],
            ['name' => 'shifts.view_own', 'group' => 'shifts', 'label' => 'View Own Shifts'],
            ['name' => 'shifts.create', 'group' => 'shifts', 'label' => 'Create Shifts'],
            ['name' => 'shifts.edit', 'group' => 'shifts', 'label' => 'Edit Shifts'],
            ['name' => 'shifts.delete', 'group' => 'shifts', 'label' => 'Delete Shifts'],
            ['name' => 'shifts.publish', 'group' => 'shifts', 'label' => 'Publish Shifts'],
            ['name' => 'open_shifts.manage', 'group' => 'shifts', 'label' => 'Manage Open Shifts'],
            ['name' => 'open_shifts.claim', 'group' => 'shifts', 'label' => 'Claim Open Shifts'],

            // Time Entries
            ['name' => 'clockin.bypass', 'group' => 'time_entries', 'label' => 'Bypass Clock-In (Dashboard Landing)'],
            ['name' => 'time_entries.clock', 'group' => 'time_entries', 'label' => 'Clock In / Out'],
            ['name' => 'time_entries.view', 'group' => 'time_entries', 'label' => 'View All Time Entries'],
            ['name' => 'time_entries.view_own', 'group' => 'time_entries', 'label' => 'View Own Time Entries'],
            ['name' => 'time_entries.edit', 'group' => 'time_entries', 'label' => 'Edit Time Entries'],
            ['name' => 'time_entries.approve', 'group' => 'time_entries', 'label' => 'Approve / Reject Time Entries'],

            // QR Code & Kiosk
            ['name' => 'kiosk.access', 'group' => 'qr', 'label' => 'Access Counter Kiosk'],
            ['name' => 'qr.display', 'group' => 'qr', 'label' => 'Display Dynamic QR Code'],

            // Reports
            ['name' => 'reports.view', 'group' => 'reports', 'label' => 'View Reports'],
            ['name' => 'reports.export', 'group' => 'reports', 'label' => 'Export Monthly Reports'],

            // Audit Logs
            ['name' => 'audit_logs.view', 'group' => 'audit_logs', 'label' => 'View Audit Logs'],

            // Settings
            ['name' => 'settings.manage', 'group' => 'settings', 'label' => 'Manage Settings'],
        ];

        $permissionIdsByName = [];
        foreach ($permissions as $perm) {
            $model = Permission::updateOrCreate(
                ['name' => $perm['name']],
                [
                    'group' => $perm['group'],
                    'label' => $perm['label'],
                ]
            );
            $permissionIdsByName[$perm['name']] = $model->id;
        }

        // Clean up deprecated legacy keys so the matrix stays clean
        Permission::whereNotIn('name', array_keys($permissionIdsByName))->delete();

        // Permissions OFF by default for ALL roles (enabled only via Roles & Permissions matrix)
        $disabledByDefault = [
            'open_shifts.manage',
            'open_shifts.claim',
            'qr.display',
        ];

        $allNames = array_values(array_diff(array_keys($permissionIdsByName), $disabledByDefault));

        $managerExcluded = [
            'restaurant.view',
            'restaurant.create',
            'restaurant.edit',
            'restaurant.status',
            'restaurant.delete',
            'roles.view',
            'roles.create',
            'roles.edit',
            'roles.delete',
        ];

        $roles = [
            [
                'name' => 'super_admin',
                'label' => 'Super Admin',
                'description' => 'Full platform access across all restaurants, roles, and permissions.',
                'is_system' => true,
                'permissions' => $allNames,
            ],
            [
                'name' => 'manager',
                'label' => 'Manager',
                'description' => 'Manages staff, schedules, clock-in approvals, and exports for their restaurant.',
                'is_system' => true,
                'permissions' => array_values(array_diff($allNames, $managerExcluded)),
            ],
            [
                'name' => 'staff',
                'label' => 'Staff',
                'description' => 'Views own schedule and clocks in/out via dynamic QR code.',
                'is_system' => true,
                'permissions' => [
                    'shifts.view_own',
                    'time_entries.clock',
                    'time_entries.view_own',
                ],
            ],
        ];

        foreach ($roles as $roleData) {
            $role = Role::updateOrCreate(
                ['name' => $roleData['name']],
                [
                    'label' => $roleData['label'],
                    'description' => $roleData['description'],
                    'is_system' => $roleData['is_system'],
                ]
            );

            $ids = array_map(
                fn (string $name) => $permissionIdsByName[$name],
                $roleData['permissions']
            );

            $role->permissions()->sync($ids);
        }
    }
}
