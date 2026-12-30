<?php

namespace Tests\Feature;

use App\Models\Permission;
use App\Models\Role;
use App\Models\Shift;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class QrClockAndHoursTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_manager_generates_qr_and_staff_clocks_in_and_out(): void
    {
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();

        // Staff cannot generate counter QR token
        $this->actingAs($staff)->getJson('/api/qr/current')->assertForbidden();

        // Manager cannot generate QR token by default (qr.display is OFF for all roles)
        $this->actingAs($manager)->getJson('/api/qr/current')->assertForbidden();

        // Grant qr.display to manager via RBAC matrix
        $managerRole = Role::where('name', 'manager')->firstOrFail();
        $qrPerm = Permission::where('name', 'qr.display')->firstOrFail();
        $managerRole->permissions()->syncWithoutDetaching([$qrPerm->id]);

        // Manager generates QR token
        $qr = $this->actingAs($manager)->getJson('/api/qr/current')->assertOk();
        $token = $qr->json('token');
        $this->assertNotEmpty($token);

        // Invalid token rejected
        $this->actingAs($staff)->postJson('/api/time-entries/clock', [
            'token' => 'invalid-token-12345',
        ])->assertUnprocessable();

        // Create an active published shift covering now() so clock-in is permitted
        Shift::create([
            'shop_id' => $staff->shop_id,
            'user_id' => $staff->id,
            'label' => 'Service',
            'position' => 'Cuisine',
            'start_at' => now()->subMinutes(10)->utc(),
            'end_at' => now()->addHours(4)->utc(),
            'status' => 'published',
        ]);

        // Clock in
        $clockIn = $this->actingAs($staff)->postJson('/api/time-entries/clock', [
            'token' => $token,
        ])->assertOk()->assertJsonPath('action', 'clock_in');

        $entryId = $clockIn->json('data.id');

        // Active entry appears in /api/time-entries/my
        $this->actingAs($staff)->getJson('/api/time-entries/my')
            ->assertOk()
            ->assertJsonPath('active_entry.id', $entryId);

        // Clock out
        $this->actingAs($staff)->postJson('/api/time-entries/clock', [
            'token' => $token,
        ])->assertOk()->assertJsonPath('action', 'clock_out');

        // Active entry is now null
        $this->actingAs($staff)->getJson('/api/time-entries/my')
            ->assertOk()
            ->assertJsonPath('active_entry', null)
            ->assertJsonPath('services_count', 1);
    }
}
