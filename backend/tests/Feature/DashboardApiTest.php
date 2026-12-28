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
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DashboardApiTest extends TestCase
{
    use RefreshDatabase;

    private Shop $shopA;
    private Shop $shopB;
    private User $superAdmin;
    private User $managerA;
    private User $staffA1;
    private User $staffA2;
    private User $staffB;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);

        $this->shopA = Shop::create([
            'name' => 'Shop A',
            'slug' => 'shop-a',
            'timezone' => 'Europe/Paris',
            'is_active' => true,
        ]);

        $this->shopB = Shop::create([
            'name' => 'Shop B',
            'slug' => 'shop-b',
            'timezone' => 'Europe/Paris',
            'is_active' => true,
        ]);

        $superRole = Role::where('name', 'super_admin')->firstOrFail();
        $managerRole = Role::where('name', 'manager')->firstOrFail();
        $staffRole = Role::where('name', 'staff')->firstOrFail();

        $this->superAdmin = User::factory()->create([
            'role_id' => $superRole->id,
            'shop_id' => null,
            'is_active' => true,
        ]);

        $this->managerA = User::factory()->create([
            'role_id' => $managerRole->id,
            'shop_id' => $this->shopA->id,
            'is_active' => true,
        ]);

        $this->staffA1 = User::factory()->create([
            'name' => 'Alice A',
            'role_id' => $staffRole->id,
            'shop_id' => $this->shopA->id,
            'is_active' => true,
        ]);

        $this->staffA2 = User::factory()->create([
            'name' => 'Bob A',
            'role_id' => $staffRole->id,
            'shop_id' => $this->shopA->id,
            'is_active' => true,
        ]);

        $this->staffB = User::factory()->create([
            'name' => 'Charlie B',
            'role_id' => $staffRole->id,
            'shop_id' => $this->shopB->id,
            'is_active' => true,
        ]);
    }

    public function test_staff_cannot_access_manager_dashboard(): void
    {
        Sanctum::actingAs($this->staffA1);

        $this->getJson('/api/dashboard/today')
            ->assertForbidden();
    }

    public function test_manager_sees_only_own_shop_data_and_correct_statuses(): void
    {
        $nowParis = CarbonImmutable::now('Europe/Paris');
        $shiftStart = $nowParis->setTime(10, 0)->utc();
        $shiftEnd = $nowParis->setTime(15, 0)->utc(); // 300 mins

        $shiftA1 = Shift::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA1->id,
            'label' => 'Ouverture',
            'position' => 'Cuisine',
            'start_at' => $shiftStart,
            'end_at' => $shiftEnd,
            'break_minutes' => 0,
            'status' => 'published',
        ]);

        Shift::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA2->id,
            'label' => 'Soir',
            'position' => 'Caisse',
            'start_at' => $shiftStart,
            'end_at' => $shiftEnd,
            'break_minutes' => 0,
            'status' => 'published',
        ]);

        // Unrelated shop B shift
        Shift::create([
            'shop_id' => $this->shopB->id,
            'user_id' => $this->staffB->id,
            'start_at' => $shiftStart,
            'end_at' => $shiftEnd,
            'status' => 'published',
        ]);

        // Staff A1 is currently clocked in
        TimeEntry::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA1->id,
            'shift_id' => $shiftA1->id,
            'clock_in_at' => $shiftStart,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($this->managerA);

        $res = $this->getJson('/api/dashboard/today?shop_id=' . $this->shopB->id)
            ->assertOk();

        $res->assertJsonPath('shop.id', $this->shopA->id)
            ->assertJsonPath('stats.on_duty_count', 1)
            ->assertJsonPath('stats.scheduled_today_count', 2)
            ->assertJsonPath('stats.pending_approvals_count', 1)
            ->assertJsonPath('stats.week_scheduled_minutes', 600);

        $scheduled = collect($res->json('scheduled_today'))->keyBy('user.id');
        $this->assertSame('working', $scheduled[$this->staffA1->id]['attendance_status']);
        $this->assertSame('not_arrived', $scheduled[$this->staffA2->id]['attendance_status']);
    }

    public function test_super_admin_can_switch_shops(): void
    {
        Sanctum::actingAs($this->superAdmin);

        $this->getJson('/api/dashboard/today?shop_id=' . $this->shopB->id)
            ->assertOk()
            ->assertJsonPath('shop.id', $this->shopB->id);
    }
}
