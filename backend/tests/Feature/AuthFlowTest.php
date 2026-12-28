<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AuthFlowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_no_public_self_registration_route_exists(): void
    {
        $response = $this->postJson('/api/register', [
            'name' => 'Hacker',
            'email' => 'hacker@example.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ]);

        $response->assertNotFound();
    }

    public function test_manager_can_login_case_insensitively_and_receives_must_change_password_flag(): void
    {
        $response = $this->postJson('/api/login', [
            'email' => 'Ammane2026@gmail.com',
            'password' => 'password',
        ]);

        $response->assertOk()
            ->assertJsonPath('user.email', 'ammane2026@gmail.com')
            ->assertJsonPath('user.role.name', 'manager')
            ->assertJsonPath('must_change_password', true);
    }

    public function test_super_admin_can_login_with_seeded_email(): void
    {
        $response = $this->postJson('/api/login', [
            'email' => 'vairavar@gmail.com',
            'password' => 'password',
        ]);

        $response->assertOk()
            ->assertJsonPath('user.email', 'vairavar@gmail.com')
            ->assertJsonPath('user.role.name', 'super_admin')
            ->assertJsonPath('user.shop', null)
            ->assertJsonPath('must_change_password', true);
    }

    public function test_inactive_user_cannot_login(): void
    {
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();
        $staff->update(['is_active' => false]);

        $response = $this->postJson('/api/login', [
            'email' => 'staff1@bwburger.local',
            'password' => 'password',
        ]);

        $response->assertForbidden();
    }

    public function test_user_can_skip_default_password_change_and_still_access_api(): void
    {
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();

        $this->actingAs($manager);

        $this->getJson('/api/me')
            ->assertOk()
            ->assertJsonPath('must_change_password', true);

        // Skipping does not block allowed endpoints
        $this->getJson('/api/users')->assertOk();

        // Still prompted on next /me check until changed
        $this->getJson('/api/me')
            ->assertOk()
            ->assertJsonPath('must_change_password', true);
    }

    public function test_change_password_clears_must_change_password_and_logs_audit(): void
    {
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();

        $this->actingAs($manager);

        $this->postJson('/api/change-password', [
            'current_password' => 'wrong-password',
            'password' => 'newsecret123',
            'password_confirmation' => 'newsecret123',
        ])->assertUnprocessable();

        $this->postJson('/api/change-password', [
            'current_password' => 'password',
            'password' => 'Password',
            'password_confirmation' => 'Password',
        ])->assertUnprocessable();

        $this->postJson('/api/change-password', [
            'current_password' => 'password',
            'password' => 'NewSecret123!',
            'password_confirmation' => 'NewSecret123!',
        ])->assertOk()->assertJsonPath('must_change_password', false);

        $manager->refresh();
        $this->assertFalse($manager->must_change_password);
        $this->assertNotNull($manager->password_changed_at);
        $this->assertTrue(Hash::check('NewSecret123!', $manager->password));

        $this->assertTrue(
            AuditLog::where('user_id', $manager->id)
                ->where('action', 'password_changed')
                ->exists()
        );
    }

    public function test_logout_succeeds(): void
    {
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();

        $this->actingAs($manager)
            ->postJson('/api/logout')
            ->assertOk();
    }

    public function test_user_can_update_language_preference(): void
    {
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();
        $this->assertSame('fr', $staff->locale);

        $this->actingAs($staff)
            ->patchJson('/api/me/preferences', ['locale' => 'es'])
            ->assertUnprocessable();

        $this->actingAs($staff)
            ->patchJson('/api/me/preferences', ['locale' => 'en'])
            ->assertOk()
            ->assertJsonPath('user.locale', 'en');

        $this->assertSame('en', $staff->refresh()->locale);

        $this->actingAs($staff)
            ->getJson('/api/me')
            ->assertOk()
            ->assertJsonPath('user.locale', 'en');
    }
}
