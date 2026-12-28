<?php

namespace Database\Seeders;

use App\Models\Role;
use App\Models\Shop;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DemoDataSeeder extends Seeder
{
    public function run(): void
    {
        $superAdminRole = Role::where('name', 'super_admin')->firstOrFail();
        $managerRole = Role::where('name', 'manager')->firstOrFail();
        $staffRole = Role::where('name', 'staff')->firstOrFail();

        $shop = Shop::updateOrCreate(
            ['slug' => 'bw-burger-orleans'],
            [
                'name' => 'Black & White Burger Orléans',
                'address' => 'Orléans, France',
                'timezone' => 'Europe/Paris',
                'max_weekly_hours' => 48,
                'max_weekly_days' => 6,
                'qr_rotation_seconds' => 30,
                'is_active' => true,
            ]
        );

        User::updateOrCreate(
            ['email' => 'vairavar@gmail.com'],
            [
                'shop_id' => null,
                'role_id' => $superAdminRole->id,
                'name' => 'Super Admin',
                'phone' => null,
                'password' => Hash::make('password'),
                'must_change_password' => true,
                'is_active' => true,
            ]
        );

        User::updateOrCreate(
            ['email' => 'ammane2026@gmail.com'],
            [
                'shop_id' => $shop->id,
                'role_id' => $managerRole->id,
                'name' => 'Kajenthiran',
                'phone' => null,
                'password' => Hash::make('password'),
                'must_change_password' => true,
                'contract_hours' => null,
                'is_active' => true,
            ]
        );

        $staffMembers = [
            ['name' => 'Staff 1', 'email' => 'staff1@bwburger.local', 'contract_hours' => 35.00],
            ['name' => 'Staff 2', 'email' => 'staff2@bwburger.local', 'contract_hours' => 35.00],
            ['name' => 'Staff 3', 'email' => 'staff3@bwburger.local', 'contract_hours' => 24.00],
            ['name' => 'Staff 4', 'email' => 'staff4@bwburger.local', 'contract_hours' => 24.00],
            ['name' => 'Staff 5', 'email' => 'staff5@bwburger.local', 'contract_hours' => 20.00],
        ];

        foreach ($staffMembers as $member) {
            User::updateOrCreate(
                ['email' => $member['email']],
                [
                    'shop_id' => $shop->id,
                    'role_id' => $staffRole->id,
                    'name' => $member['name'],
                    'phone' => null,
                    'password' => Hash::make('password'),
                    'must_change_password' => true,
                    'contract_hours' => $member['contract_hours'],
                    'is_active' => true,
                ]
            );
        }
    }
}
