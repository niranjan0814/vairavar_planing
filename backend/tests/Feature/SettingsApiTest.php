<?php

namespace Tests\Feature;

use App\Models\Role;
use App\Models\Shift;
use App\Models\Shop;
use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SettingsApiTest extends TestCase
{
    use RefreshDatabase;

    private Shop $shopA;
    private Shop $shopB;
    private User $managerA;
    private User $staffA;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);

        $this->shopA = Shop::create(['name' => 'Shop A', 'slug' => 'shop-a', 'timezone' => 'Europe/Paris', 'is_active' => true]);
        $this->shopB = Shop::create(['name' => 'Shop B', 'slug' => 'shop-b', 'timezone' => 'Europe/Paris', 'is_active' => true]);

        $managerRole = Role::where('name', 'manager')->firstOrFail();
        $staffRole = Role::where('name', 'staff')->firstOrFail();

        $this->managerA = User::factory()->create(['role_id' => $managerRole->id, 'shop_id' => $this->shopA->id, 'is_active' => true]);
        $this->staffA = User::factory()->create(['role_id' => $staffRole->id, 'shop_id' => $this->shopA->id, 'is_active' => true]);
    }

    public function test_staff_cannot_access_settings(): void
    {
        Sanctum::actingAs($this->staffA);

        $this->getJson('/api/settings')->assertForbidden();
        $this->putJson('/api/settings', ['clock_in_grace_minutes' => 15])->assertForbidden();
    }

    public function test_manager_can_update_own_shop_grace_period_and_kiosk_enforces_it(): void
    {
        Sanctum::actingAs($this->managerA);

        // Cannot modify another shop
        $this->putJson('/api/settings', [
            'shop_id' => $this->shopB->id,
            'clock_in_grace_minutes' => 10,
        ])->assertForbidden();

        // Validation bounds
        $this->putJson('/api/settings', ['clock_in_grace_minutes' => -5])->assertUnprocessable();
        $this->putJson('/api/settings', ['clock_in_grace_minutes' => 200])->assertUnprocessable();

        // Update Shop A to 15 min
        $this->putJson('/api/settings', ['clock_in_grace_minutes' => 15])
            ->assertOk()
            ->assertJsonPath('shop.clock_in_grace_minutes', 15);

        $nowParis = CarbonImmutable::now('Europe/Paris')->setTime(16, 40);
        $this->travelTo($nowParis->utc());

        Shift::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA->id,
            'start_at' => $nowParis->setTime(17, 0)->utc(),
            'end_at' => $nowParis->setTime(22, 0)->utc(),
            'status' => 'published',
        ]);

        // At 16:40 with 15 min grace -> opens at 16:45 -> can_clock_in MUST be false!
        $this->getJson('/api/kiosk/roster')
            ->assertOk()
            ->assertJsonPath('shop.clock_in_grace_minutes', 15)
            ->assertJsonPath('roster.0.can_clock_in', false);

        // Direct clock-in attempt at 16:40 -> blocked!
        $res = $this->postJson('/api/kiosk/clock', [
            'user_id' => $this->staffA->id,
        ])->assertUnprocessable();

        $this->assertStringContainsString('16:45', $res->json('message'));

        // At 16:46 -> inside 15 min grace -> can_clock_in is true!
        $this->travelTo($nowParis->setTime(16, 46)->utc());
        $this->getJson('/api/kiosk/roster')
            ->assertOk()
            ->assertJsonPath('roster.0.can_clock_in', true);
    }
}
