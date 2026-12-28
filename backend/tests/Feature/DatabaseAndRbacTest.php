<?php

namespace Tests\Feature;

use App\Models\Shift;
use App\Models\Shop;
use App\Models\TimeEntry;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class DatabaseAndRbacTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_health_endpoint_returns_ok(): void
    {
        $response = $this->getJson('/api/health');

        $response->assertOk()->assertJson(['status' => 'ok']);
    }

    public function test_seeded_roles_and_permissions_work_dynamically(): void
    {
        $admin = User::where('email', 'vairavar@gmail.com')->firstOrFail();
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();

        $this->assertTrue($admin->isSuperAdmin());
        $this->assertNull($admin->shop_id);
        $this->assertTrue($admin->hasPermission('restaurant.view'));
        $this->assertTrue($admin->hasPermission('restaurant.create'));
        $this->assertTrue($admin->hasPermission('roles.edit'));

        $this->assertTrue($manager->hasRole('manager'));
        $this->assertTrue($manager->hasPermission('shifts.create'));
        $this->assertTrue($manager->hasPermission('time_entries.approve'));
        $this->assertFalse($manager->hasPermission('restaurant.create'));
        $this->assertFalse($manager->hasPermission('roles.edit'));

        $this->assertTrue($staff->hasRole('staff'));
        $this->assertTrue($staff->hasPermission('shifts.view_own'));
        $this->assertTrue($staff->hasPermission('time_entries.clock'));
        $this->assertTrue($staff->hasPermission('time_entries.view_own'));
        $this->assertFalse($staff->hasPermission('shifts.create'));
        $this->assertFalse($staff->hasPermission('time_entries.approve'));
    }

    public function test_postgresql_rejects_invalid_shift_and_time_entry_constraints(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('CHECK constraints are enforced on PostgreSQL.');
        }

        $shop = Shop::firstOrFail();
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();

        $this->expectException(QueryException::class);
        Shift::create([
            'shop_id' => $shop->id,
            'user_id' => $staff->id,
            'start_at' => now()->addHours(2),
            'end_at' => now(),
            'break_minutes' => 0,
            'status' => 'draft',
        ]);
    }

    public function test_postgresql_rejects_invalid_time_entry_status(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('CHECK constraints are enforced on PostgreSQL.');
        }

        $shop = Shop::firstOrFail();
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();

        $this->expectException(QueryException::class);
        TimeEntry::create([
            'shop_id' => $shop->id,
            'user_id' => $staff->id,
            'clock_in_at' => now(),
            'status' => 'invalid_status',
        ]);
    }
}
