<?php

namespace Tests\Feature;

use App\Models\Role;
use App\Models\Shift;
use App\Models\Shop;
use App\Models\TimeEntry;
use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class KioskApiTest extends TestCase
{
    use RefreshDatabase;

    private Shop $shopA;
    private Shop $shopB;
    private User $managerA;
    private User $managerB;
    private User $staffA;

    // 1x1 transparent PNG data URL
    private const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->seed(RolePermissionSeeder::class);

        $this->shopA = Shop::create(['name' => 'Shop A', 'slug' => 'shop-a', 'timezone' => 'Europe/Paris', 'is_active' => true]);
        $this->shopB = Shop::create(['name' => 'Shop B', 'slug' => 'shop-b', 'timezone' => 'Europe/Paris', 'is_active' => true]);

        $managerRole = Role::where('name', 'manager')->firstOrFail();
        $staffRole = Role::where('name', 'staff')->firstOrFail();

        $this->managerA = User::factory()->create(['role_id' => $managerRole->id, 'shop_id' => $this->shopA->id, 'is_active' => true]);
        $this->managerB = User::factory()->create(['role_id' => $managerRole->id, 'shop_id' => $this->shopB->id, 'is_active' => true]);
        $this->staffA = User::factory()->create(['role_id' => $staffRole->id, 'shop_id' => $this->shopA->id, 'is_active' => true]);
    }

    public function test_staff_cannot_access_kiosk_endpoints(): void
    {
        Sanctum::actingAs($this->staffA);

        $this->getJson('/api/kiosk/roster')->assertForbidden();
        $this->postJson('/api/kiosk/clock', ['user_id' => $this->staffA->id])->assertForbidden();
    }

    public function test_kiosk_clock_in_and_out_with_photo_signature_and_private_media(): void
    {
        $nowParis = CarbonImmutable::now('Europe/Paris')->setTime(17, 0);
        $this->travelTo($nowParis->utc());

        Shift::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA->id,
            'label' => 'Fermeture',
            'position' => 'Cuisine',
            'start_at' => $nowParis->setTime(17, 0)->utc(),
            'end_at' => $nowParis->setTime(23, 0)->utc(),
            'status' => 'published',
        ]);

        Sanctum::actingAs($this->managerA);

        $this->getJson('/api/kiosk/roster')
            ->assertOk()
            ->assertJsonCount(1, 'roster')
            ->assertJsonPath('roster.0.user.id', $this->staffA->id);

        // Clock in with front-camera photo
        $in = $this->postJson('/api/kiosk/clock', [
            'user_id' => $this->staffA->id,
            'photo_base64' => self::TINY_PNG,
        ])->assertOk();

        $entryId = $in->json('data.id');
        $in->assertJsonPath('action', 'clock_in')
            ->assertJsonPath('data.clock_method', 'kiosk')
            ->assertJsonPath('data.has_clock_in_photo', true);

        // Clock out 1h past planned shift (overtime allowed!) with photo + signature
        $this->travelTo($nowParis->addHours(7)->utc());
        $out = $this->postJson('/api/kiosk/clock', [
            'user_id' => $this->staffA->id,
            'photo_base64' => self::TINY_PNG,
            'signature_base64' => self::TINY_PNG,
        ])->assertOk();

        $out->assertJsonPath('action', 'clock_out')
            ->assertJsonPath('data.has_clock_out_photo', true)
            ->assertJsonPath('data.has_signature', true);

        // Own shop Manager can view proof media
        $this->get("/api/time-entries/{$entryId}/media/clock_in_photo")->assertOk();
        $this->get("/api/time-entries/{$entryId}/media/signature")->assertOk();

        // Other shop Manager gets 403
        Sanctum::actingAs($this->managerB);
        $this->get("/api/time-entries/{$entryId}/media/clock_in_photo")->assertForbidden();
    }

    public function test_stale_forgotten_entry_auto_closes_when_clocking_in_next_day(): void
    {
        $yesterday = CarbonImmutable::now('Europe/Paris')->subDay();
        $today = CarbonImmutable::now('Europe/Paris');

        $oldShift = Shift::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA->id,
            'start_at' => $yesterday->setTime(11, 0)->utc(),
            'end_at' => $yesterday->setTime(15, 0)->utc(),
            'status' => 'published',
        ]);

        $oldEntry = TimeEntry::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA->id,
            'shift_id' => $oldShift->id,
            'clock_in_at' => $yesterday->setTime(11, 0)->utc(),
            'clock_out_at' => null,
            'status' => 'pending',
        ]);

        $todayShift = Shift::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA->id,
            'start_at' => $today->setTime(17, 0)->utc(),
            'end_at' => $today->setTime(23, 0)->utc(),
            'status' => 'published',
        ]);

        $this->travelTo($today->setTime(17, 5)->utc());
        Sanctum::actingAs($this->managerA);

        $res = $this->postJson('/api/kiosk/clock', [
            'user_id' => $this->staffA->id,
        ])->assertOk();

        $res->assertJsonPath('action', 'clock_in')
            ->assertJsonPath('data.shift_id', $todayShift->id);

        $oldEntry->refresh();
        $this->assertTrue($oldEntry->auto_closed);
        $this->assertNotNull($oldEntry->clock_out_at);
    }

    public function test_kiosk_pin_enforcement_and_break_tracking(): void
    {
        $this->staffA->update(['kiosk_pin_hash' => Hash::make('4321')]);
        $nowParis = CarbonImmutable::now('Europe/Paris')->setTime(11, 0);
        $this->travelTo($nowParis->utc());

        Shift::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA->id,
            'start_at' => $nowParis->setTime(11, 0)->utc(),
            'end_at' => $nowParis->setTime(17, 0)->utc(),
            'status' => 'published',
        ]);

        Sanctum::actingAs($this->managerA);

        // Wrong PIN rejected
        $this->postJson('/api/kiosk/clock', [
            'user_id' => $this->staffA->id,
            'pin' => '9999',
        ])->assertUnprocessable();

        // Correct PIN clocks in
        $this->postJson('/api/kiosk/clock', [
            'user_id' => $this->staffA->id,
            'pin' => '4321',
        ])->assertOk()->assertJsonPath('action', 'clock_in');

        // Start break at 13:00
        $this->travelTo($nowParis->setTime(13, 0)->utc());
        $this->postJson('/api/kiosk/break', [
            'user_id' => $this->staffA->id,
            'pin' => '4321',
        ])->assertOk()
            ->assertJsonPath('action', 'break_start')
            ->assertJsonPath('data.is_on_break', true);

        // End break at 13:25 -> 25 minutes accumulated
        $this->travelTo($nowParis->setTime(13, 25)->utc());
        $this->postJson('/api/kiosk/break', [
            'user_id' => $this->staffA->id,
            'pin' => '4321',
        ])->assertOk()
            ->assertJsonPath('action', 'break_end')
            ->assertJsonPath('data.is_on_break', false)
            ->assertJsonPath('data.break_minutes', 25);
    }
}
