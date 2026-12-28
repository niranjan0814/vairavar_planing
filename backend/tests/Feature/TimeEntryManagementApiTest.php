<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Role;
use App\Models\Shop;
use App\Models\TimeEntry;
use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TimeEntryManagementApiTest extends TestCase
{
    use RefreshDatabase;

    private Shop $shopA;
    private Shop $shopB;
    private User $managerA;
    private User $staffA;
    private User $staffB;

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
        $this->staffB = User::factory()->create(['role_id' => $staffRole->id, 'shop_id' => $this->shopB->id, 'is_active' => true]);
    }

    public function test_staff_cannot_access_manager_time_entry_endpoints(): void
    {
        $entry = TimeEntry::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA->id,
            'clock_in_at' => now()->subHours(2)->utc(),
            'status' => 'pending',
        ]);

        Sanctum::actingAs($this->staffA);

        $this->getJson('/api/time-entries')->assertForbidden();
        $this->putJson("/api/time-entries/{$entry->id}", ['break_minutes' => 15])->assertForbidden();
        $this->patchJson("/api/time-entries/{$entry->id}/status", ['status' => 'approved'])->assertForbidden();
    }

    public function test_manager_can_list_edit_approve_and_reject_entries_in_own_shop(): void
    {
        $base = CarbonImmutable::now('Europe/Paris')->setTime(9, 0)->utc();

        $entryA = TimeEntry::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA->id,
            'clock_in_at' => $base,
            'clock_out_at' => null,
            'status' => 'pending',
        ]);

        $entryB = TimeEntry::create([
            'shop_id' => $this->shopB->id,
            'user_id' => $this->staffB->id,
            'clock_in_at' => $base,
            'clock_out_at' => $base->addHours(5),
            'status' => 'pending',
        ]);

        Sanctum::actingAs($this->managerA);

        // Manager only sees Shop A
        $this->getJson('/api/time-entries')
            ->assertOk()
            ->assertJsonCount(1, 'entries')
            ->assertJsonPath('stats.pending_count', 1);

        // Cannot approve open entry (no clock_out_at)
        $this->patchJson("/api/time-entries/{$entryA->id}/status", ['status' => 'approved'])
            ->assertUnprocessable();

        // Cannot edit Shop B entry
        $this->putJson("/api/time-entries/{$entryB->id}", ['break_minutes' => 10])
            ->assertForbidden();

        // Edit clock-out + break on Entry A without reason -> 422
        $this->putJson("/api/time-entries/{$entryA->id}", [
            'clock_out_at' => $base->addHours(6)->toISOString(),
            'break_minutes' => 30,
        ])->assertUnprocessable();

        // Edit clock-out + break on Entry A with mandatory reason (6h gross - 30m break = 330m)
        $this->putJson("/api/time-entries/{$entryA->id}", [
            'clock_out_at' => $base->addHours(6)->toISOString(),
            'break_minutes' => 30,
            'notes' => 'Staff forgot to clock out',
        ])->assertOk()->assertJsonPath('data.duration_minutes', 330);

        // Approve Entry A
        $this->patchJson("/api/time-entries/{$entryA->id}/status", ['status' => 'approved'])
            ->assertOk()
            ->assertJsonPath('data.status', 'approved')
            ->assertJsonPath('data.approved_by', $this->managerA->id);

        // Approved entry is locked -> 422
        $this->putJson("/api/time-entries/{$entryA->id}", [
            'break_minutes' => 0,
            'notes' => 'Try editing after approval',
        ])->assertUnprocessable();

        // Staff /my reflects validated hours
        Sanctum::actingAs($this->staffA);
        $this->getJson('/api/time-entries/my')
            ->assertOk()
            ->assertJsonPath('validated_minutes', 330);

        // Audit logs recorded
        $this->assertTrue(AuditLog::where('entity_type', 'time_entry')->where('action', 'updated')->exists());
        $this->assertTrue(AuditLog::where('entity_type', 'time_entry')->where('action', 'approved')->exists());
    }

    public function test_bulk_approve_approves_only_completed_pending_entries_in_own_shop(): void
    {
        $nowParis = CarbonImmutable::now('Europe/Paris');
        $month = $nowParis->format('Y-m');
        $base = $nowParis->setTime(10, 0)->utc();

        // Completed pending in Shop A -> should be approved
        $e1 = TimeEntry::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA->id,
            'clock_in_at' => $base,
            'clock_out_at' => $base->addHours(4),
            'status' => 'pending',
        ]);

        // Open pending in Shop A -> must stay pending
        $eOpen = TimeEntry::create([
            'shop_id' => $this->shopA->id,
            'user_id' => $this->staffA->id,
            'clock_in_at' => $base->addHours(5),
            'clock_out_at' => null,
            'status' => 'pending',
        ]);

        // Completed pending in Shop B -> must NOT be touched by Manager A
        $eOtherShop = TimeEntry::create([
            'shop_id' => $this->shopB->id,
            'user_id' => $this->staffB->id,
            'clock_in_at' => $base,
            'clock_out_at' => $base->addHours(4),
            'status' => 'pending',
        ]);

        Sanctum::actingAs($this->managerA);

        $this->postJson('/api/time-entries/bulk-approve', ['month' => $month])
            ->assertOk()
            ->assertJsonPath('approved_count', 1);

        $this->assertSame('approved', $e1->fresh()->status);
        $this->assertSame('pending', $eOpen->fresh()->status);
        $this->assertSame('pending', $eOtherShop->fresh()->status);
    }
}
