<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Shop;
use App\Models\TimeEntry;
use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuditLogAndLaborCostApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_manager_can_filter_audit_logs_and_staff_is_forbidden(): void
    {
        $shop = Shop::firstOrFail();
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();

        AuditLog::create([
            'shop_id' => $shop->id,
            'user_id' => $manager->id,
            'entity_type' => 'shift',
            'entity_id' => 101,
            'action' => 'created',
            'new_values' => ['label' => 'Open'],
        ]);

        AuditLog::create([
            'shop_id' => $shop->id,
            'user_id' => $manager->id,
            'entity_type' => 'time_entry',
            'entity_id' => 202,
            'action' => 'approved',
            'old_values' => ['status' => 'pending'],
            'new_values' => ['status' => 'approved'],
        ]);

        // Staff forbidden
        $this->actingAs($staff)
            ->getJson('/api/audit-logs')
            ->assertStatus(403);

        // Manager lists filtered by entity_type
        $this->actingAs($manager)
            ->getJson('/api/audit-logs?entity_type=time_entry')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.action', 'approved')
            ->assertJsonPath('meta.total', 1);
    }

    public function test_labor_cost_calculates_actual_cost_and_ratio_and_blocks_staff(): void
    {
        $shop = Shop::firstOrFail();
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $staff1 = User::where('email', 'staff1@bwburger.local')->firstOrFail();
        $staff2 = User::where('email', 'staff2@bwburger.local')->firstOrFail();

        // Set hourly rate on staff1 only (15 EUR/h)
        $staff1->hourly_rate = 15.00;
        $staff1->save();

        // Target day inside current month in Europe/Paris
        $dayLocal = CarbonImmutable::now('Europe/Paris')->startOfMonth()->addDays(2);
        $dateStr = $dayLocal->toDateString();
        $monthStr = $dayLocal->format('Y-m');

        // staff1 worked 4 hours (approved) => 60 EUR
        TimeEntry::create([
            'shop_id' => $shop->id,
            'user_id' => $staff1->id,
            'clock_in_at' => $dayLocal->setTime(11, 0)->utc(),
            'clock_out_at' => $dayLocal->setTime(15, 0)->utc(),
            'break_minutes' => 0,
            'status' => 'approved',
            'clock_method' => 'qr',
        ]);

        // staff2 worked 2 hours (pending, NO hourly rate) => triggers missing_rate_users
        TimeEntry::create([
            'shop_id' => $shop->id,
            'user_id' => $staff2->id,
            'clock_in_at' => $dayLocal->setTime(18, 0)->utc(),
            'clock_out_at' => $dayLocal->setTime(20, 0)->utc(),
            'break_minutes' => 0,
            'status' => 'pending',
            'clock_method' => 'qr',
        ]);

        // Staff forbidden
        $this->actingAs($staff1)
            ->getJson("/api/reports/labor-cost?month={$monthStr}")
            ->assertStatus(403);

        // Manager records daily sales = 200 EUR
        $this->actingAs($manager)
            ->putJson('/api/reports/labor-cost/sales', [
                'sale_date' => $dateStr,
                'revenue' => 200,
                'notes' => 'Good lunch rush',
            ])
            ->assertOk()
            ->assertJsonPath('data.revenue', 200);

        // All completed: cost = 60, revenue = 200 => ratio = 30.0%
        $res = $this->actingAs($manager)
            ->getJson("/api/reports/labor-cost?month={$monthStr}&status=all_completed")
            ->assertOk()
            ->assertJsonPath('summary.total_revenue', 200)
            ->assertJsonPath('summary.total_actual_cost', 60)
            ->assertJsonPath('summary.overall_ratio_percent', 30)
            ->assertJsonPath('summary.total_worked_minutes', 360);

        $this->assertContains($staff2->name, $res->json('summary.missing_rate_users'));

        // Approved only: worked_minutes = 240, no missing rate users
        $this->actingAs($manager)
            ->getJson("/api/reports/labor-cost?month={$monthStr}&status=approved")
            ->assertOk()
            ->assertJsonPath('summary.total_worked_minutes', 240)
            ->assertJsonCount(0, 'summary.missing_rate_users');
    }
}
