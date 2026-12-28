<?php

namespace Tests\Feature;

use App\Mail\WelcomeTemporaryPasswordMail;
use App\Models\Permission;
use App\Models\Role;
use App\Models\Shop;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class UserAndRoleManagementTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_super_admin_can_create_manager_with_auto_generated_emailed_password(): void
    {
        Mail::fake();

        $admin = User::where('email', 'vairavar@gmail.com')->firstOrFail();
        $managerRole = Role::where('name', 'manager')->firstOrFail();
        $shop = Shop::firstOrFail();

        $response = $this->actingAs($admin)->postJson('/api/users', [
            'name' => 'Second Manager',
            'email' => 'Manager2@Example.com',
            'role_id' => $managerRole->id,
            'shop_id' => $shop->id,
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.email', 'manager2@example.com')
            ->assertJsonPath('data.must_change_password', true)
            ->assertJsonPath('data.role.name', 'manager');

        $sentTempPassword = null;
        Mail::assertSent(WelcomeTemporaryPasswordMail::class, function (WelcomeTemporaryPasswordMail $mail) use (&$sentTempPassword) {
            $sentTempPassword = $mail->temporaryPassword;

            return $mail->hasTo('manager2@example.com') && strlen($mail->temporaryPassword) === 12;
        });

        $created = User::where('email', 'manager2@example.com')->firstOrFail();
        $this->assertTrue(Hash::check($sentTempPassword, $created->password));
    }

    public function test_manager_can_create_staff_in_own_shop_only(): void
    {
        Mail::fake();

        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $staffRole = Role::where('name', 'staff')->firstOrFail();
        $managerRole = Role::where('name', 'manager')->firstOrFail();
        $otherShop = Shop::create([
            'name' => 'Other Shop',
            'slug' => 'other-shop',
            'timezone' => 'Europe/Paris',
        ]);

        // Manager creates staff in own shop -> OK
        $this->actingAs($manager)->postJson('/api/users', [
            'name' => 'New Staff',
            'email' => 'newstaff@bwburger.local',
            'role_id' => $staffRole->id,
        ])->assertCreated()
            ->assertJsonPath('data.shop.id', $manager->shop_id);

        Mail::assertSent(WelcomeTemporaryPasswordMail::class);

        // Manager cannot create another manager -> 403
        $this->actingAs($manager)->postJson('/api/users', [
            'name' => 'Unauthorized Manager',
            'email' => 'badmanager@bwburger.local',
            'role_id' => $managerRole->id,
        ])->assertForbidden();

        // Manager cannot create staff in another shop -> 403
        $this->actingAs($manager)->postJson('/api/users', [
            'name' => 'Other Shop Staff',
            'email' => 'other@example.com',
            'role_id' => $staffRole->id,
            'shop_id' => $otherShop->id,
        ])->assertForbidden();

        // Manager cannot view user in another shop -> 403
        $otherUser = User::create([
            'shop_id' => $otherShop->id,
            'role_id' => $staffRole->id,
            'name' => 'Outsider',
            'email' => 'outsider@example.com',
            'password' => 'secret123',
            'must_change_password' => true,
        ]);

        $this->actingAs($manager)->getJson("/api/users/{$otherUser->id}")->assertForbidden();
        $this->actingAs($manager)->putJson("/api/users/{$otherUser->id}", ['name' => 'Hacked'])->assertForbidden();
        $this->actingAs($manager)->deleteJson("/api/users/{$otherUser->id}")->assertForbidden();
    }

    public function test_staff_cannot_access_user_or_role_management(): void
    {
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();

        $this->actingAs($staff)->getJson('/api/users')->assertForbidden();
        $this->actingAs($staff)->getJson('/api/roles')->assertForbidden();
        $this->actingAs($staff)->getJson('/api/permissions')->assertForbidden();
    }

    public function test_super_admin_can_manage_custom_roles_and_sync_permissions(): void
    {
        $admin = User::where('email', 'vairavar@gmail.com')->firstOrFail();
        $shiftsView = Permission::where('name', 'shifts.view')->firstOrFail();
        $shiftsCreate = Permission::where('name', 'shifts.create')->firstOrFail();

        // Create custom role
        $create = $this->actingAs($admin)->postJson('/api/roles', [
            'name' => 'shift_leader',
            'label' => 'Shift Leader',
            'permission_ids' => [$shiftsView->id],
        ])->assertCreated();

        $roleId = $create->json('data.id');

        // Sync permissions dynamically
        $this->actingAs($admin)->putJson("/api/roles/{$roleId}/permissions", [
            'permission_ids' => [$shiftsView->id, $shiftsCreate->id],
        ])->assertOk()
            ->assertJsonCount(2, 'data.permissions');

        // Cannot delete system role
        $systemRole = Role::where('name', 'manager')->firstOrFail();
        $this->actingAs($admin)->deleteJson("/api/roles/{$systemRole->id}")->assertUnprocessable();

        // Cannot strip roles.view / roles.edit from super_admin
        $superAdminRole = Role::where('name', 'super_admin')->firstOrFail();
        $this->actingAs($admin)->putJson("/api/roles/{$superAdminRole->id}/permissions", [
            'permission_ids' => [$shiftsView->id],
        ])->assertUnprocessable();

        // Can delete custom role with no users
        $this->actingAs($admin)->deleteJson("/api/roles/{$roleId}")->assertOk();
    }

    public function test_users_status_toggle_and_single_super_admin_rule(): void
    {
        $admin = User::where('email', 'vairavar@gmail.com')->firstOrFail();
        $superAdminRole = Role::where('name', 'super_admin')->firstOrFail();
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();

        // Cannot create a second super_admin
        $this->actingAs($admin)->postJson('/api/users', [
            'name' => 'Second Admin',
            'email' => 'admin2@example.com',
            'role_id' => $superAdminRole->id,
        ])->assertUnprocessable();

        // Cannot promote another user to super_admin
        $this->actingAs($admin)->putJson("/api/users/{$staff->id}", [
            'role_id' => $superAdminRole->id,
        ])->assertUnprocessable();

        // Super Admin can disable and re-enable staff via users.status
        $this->actingAs($admin)->patchJson("/api/users/{$staff->id}/status", [
            'is_active' => false,
        ])->assertOk()->assertJsonPath('data.is_active', false);

        $this->actingAs($admin)->patchJson("/api/users/{$staff->id}/status", [
            'is_active' => true,
        ])->assertOk()->assertJsonPath('data.is_active', true);

        // Cannot disable self (Super Admin)
        $this->actingAs($admin)->patchJson("/api/users/{$admin->id}/status", [
            'is_active' => false,
        ])->assertUnprocessable();
    }
}
