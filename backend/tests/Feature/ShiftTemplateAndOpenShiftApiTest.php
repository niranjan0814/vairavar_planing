<?php

namespace Tests\Feature;

use App\Models\Permission;
use App\Models\Role;
use App\Models\Shift;
use App\Models\ShiftTemplate;
use App\Models\Shop;
use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ShiftTemplateAndOpenShiftApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_manager_can_crud_shift_templates_with_duration_validation(): void
    {
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();

        // Invalid: end before start
        $this->actingAs($manager)
            ->postJson('/api/shift-templates', [
                'name' => 'Bad shift',
                'start_time' => '15:00',
                'end_time' => '11:00',
                'break_minutes' => 0,
            ])
            ->assertStatus(422);

        // Invalid: break >= duration
        $this->actingAs($manager)
            ->postJson('/api/shift-templates', [
                'name' => 'Too much break',
                'start_time' => '11:00',
                'end_time' => '12:00',
                'break_minutes' => 60,
            ])
            ->assertStatus(422);

        // Create valid template
        $create = $this->actingAs($manager)
            ->postJson('/api/shift-templates', [
                'name' => 'Morning Kitchen',
                'start_time' => '11:00',
                'end_time' => '15:00',
                'break_minutes' => 30,
                'label' => 'Open',
                'position' => 'Kitchen',
                'notes' => 'Prep grill',
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.name', 'Morning Kitchen')
            ->assertJsonPath('data.break_minutes', 30);

        $templateId = $create->json('data.id');

        // List
        $this->actingAs($manager)
            ->getJson('/api/shift-templates')
            ->assertOk()
            ->assertJsonCount(1, 'data');

        // Update
        $this->actingAs($manager)
            ->putJson("/api/shift-templates/{$templateId}", [
                'name' => 'Morning Kitchen Plus',
                'end_time' => '16:00',
            ])
            ->assertOk()
            ->assertJsonPath('data.name', 'Morning Kitchen Plus')
            ->assertJsonPath('data.end_time', '16:00');

        // Delete
        $this->actingAs($manager)
            ->deleteJson("/api/shift-templates/{$templateId}")
            ->assertOk();

        $this->assertDatabaseMissing('shift_templates', ['id' => $templateId]);
    }

    public function test_open_shifts_and_qr_are_denied_by_default(): void
    {
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();
        $futureDay = CarbonImmutable::now('Europe/Paris')->addDays(2)->startOfDay();

        // Manager cannot create open shift by default
        $this->actingAs($manager)
            ->postJson('/api/shifts', [
                'user_id' => null,
                'start_at' => $futureDay->setTime(11, 0)->utc()->toISOString(),
                'end_at' => $futureDay->setTime(15, 0)->utc()->toISOString(),
            ])
            ->assertStatus(403);

        // Manager cannot display QR by default, but CAN access Counter Kiosk
        $this->actingAs($manager)->getJson('/api/qr/current')->assertStatus(403);
        $this->actingAs($manager)->getJson('/api/kiosk/roster')->assertOk();

        // Staff cannot list open shifts by default
        $this->actingAs($staff)->getJson('/api/shifts/open')->assertStatus(403);
    }

    private function grantPermission(string $roleName, string $permissionName): void
    {
        $role = Role::where('name', $roleName)->firstOrFail();
        $perm = Permission::where('name', $permissionName)->firstOrFail();
        $role->permissions()->syncWithoutDetaching([$perm->id]);
    }

    public function test_open_shift_can_be_created_published_listed_and_claimed_once(): void
    {
        $this->grantPermission('manager', 'open_shifts.manage');
        $this->grantPermission('staff', 'open_shifts.claim');
        $shop = Shop::firstOrFail();
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $staff1 = User::where('email', 'staff1@bwburger.local')->firstOrFail();
        $staff2 = User::where('email', 'staff2@bwburger.local')->firstOrFail();

        $futureDay = CarbonImmutable::now('Europe/Paris')->addDays(2)->startOfDay();
        $startAt = $futureDay->setTime(11, 0)->utc();
        $endAt = $futureDay->setTime(15, 0)->utc();

        // Create unassigned Open Shift
        $res = $this->actingAs($manager)
            ->postJson('/api/shifts', [
                'user_id' => null,
                'label' => 'Open',
                'position' => 'Kitchen',
                'start_at' => $startAt->toISOString(),
                'end_at' => $endAt->toISOString(),
                'break_minutes' => 30,
                'status' => 'published',
            ])
            ->assertStatus(201)
            ->assertJsonPath('data.user_id', null)
            ->assertJsonPath('data.user', null);

        $shiftId = $res->json('data.id');

        // Staff sees it in /api/shifts/open without conflict
        $this->actingAs($staff1)
            ->getJson('/api/shifts/open')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $shiftId)
            ->assertJsonPath('data.0.has_conflict', false);

        // Staff 1 claims it
        $this->actingAs($staff1)
            ->postJson("/api/shifts/{$shiftId}/claim")
            ->assertOk()
            ->assertJsonPath('data.user_id', $staff1->id);

        // Staff 2 gets 409 Conflict
        $this->actingAs($staff2)
            ->postJson("/api/shifts/{$shiftId}/claim")
            ->assertStatus(409);

        // Open shifts list is now empty
        $this->actingAs($staff2)
            ->getJson('/api/shifts/open')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        // Audit log recorded
        $this->assertDatabaseHas('audit_logs', [
            'entity_type' => 'shift',
            'entity_id' => $shiftId,
            'action' => 'claimed',
            'user_id' => $staff1->id,
        ]);
    }

    public function test_open_shift_claim_blocks_overlap_and_draft_shifts(): void
    {
        $this->grantPermission('staff', 'open_shifts.claim');
        $shop = Shop::firstOrFail();
        $staff1 = User::where('email', 'staff1@bwburger.local')->firstOrFail();

        $futureDay = CarbonImmutable::now('Europe/Paris')->addDays(3)->startOfDay();

        // Existing shift for staff1
        Shift::create([
            'shop_id' => $shop->id,
            'user_id' => $staff1->id,
            'start_at' => $futureDay->setTime(10, 0)->utc(),
            'end_at' => $futureDay->setTime(14, 0)->utc(),
            'status' => 'published',
        ]);

        // Overlapping published open shift
        $overlapOpen = Shift::create([
            'shop_id' => $shop->id,
            'user_id' => null,
            'start_at' => $futureDay->setTime(12, 0)->utc(),
            'end_at' => $futureDay->setTime(16, 0)->utc(),
            'status' => 'published',
        ]);

        // Draft open shift
        $draftOpen = Shift::create([
            'shop_id' => $shop->id,
            'user_id' => null,
            'start_at' => $futureDay->setTime(18, 0)->utc(),
            'end_at' => $futureDay->setTime(22, 0)->utc(),
            'status' => 'draft',
        ]);

        // List shows only published and flags conflict
        $this->actingAs($staff1)
            ->getJson('/api/shifts/open')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $overlapOpen->id)
            ->assertJsonPath('data.0.has_conflict', true);

        // Claim overlapping -> 422
        $this->actingAs($staff1)
            ->postJson("/api/shifts/{$overlapOpen->id}/claim")
            ->assertStatus(422);

        // Claim draft -> 422
        $this->actingAs($staff1)
            ->postJson("/api/shifts/{$draftOpen->id}/claim")
            ->assertStatus(422);
    }

    public function test_copy_week_preserves_open_shifts_and_kiosk_ignores_them(): void
    {
        $this->grantPermission('manager', 'open_shifts.manage');
        $shop = Shop::firstOrFail();
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();

        $nextMonday = CarbonImmutable::now('Europe/Paris')->addWeek()->startOfWeek(CarbonImmutable::MONDAY);
        $sourceWeek = sprintf('%04d-W%02d', $nextMonday->isoWeekYear, $nextMonday->isoWeek);
        $targetMonday = $nextMonday->addWeek();
        $targetWeek = sprintf('%04d-W%02d', $targetMonday->isoWeekYear, $targetMonday->isoWeek);

        Shift::create([
            'shop_id' => $shop->id,
            'user_id' => null,
            'label' => 'Extra',
            'position' => 'Service',
            'start_at' => $nextMonday->setTime(18, 0)->utc(),
            'end_at' => $nextMonday->setTime(22, 0)->utc(),
            'status' => 'published',
        ]);

        $this->actingAs($manager)
            ->postJson('/api/shifts/copy-week', [
                'source_week' => $sourceWeek,
                'target_week' => $targetWeek,
            ])
            ->assertOk()
            ->assertJsonPath('copied', 1)
            ->assertJsonPath('skipped', 0);

        // Also create an open shift today and confirm Kiosk skips it
        $todayParis = CarbonImmutable::now('Europe/Paris');
        Shift::create([
            'shop_id' => $shop->id,
            'user_id' => null,
            'label' => 'Open Today',
            'start_at' => $todayParis->startOfHour()->utc(),
            'end_at' => $todayParis->startOfHour()->addHours(2)->utc(),
            'status' => 'published',
        ]);

        $roster = $this->actingAs($manager)
            ->getJson('/api/kiosk/roster')
            ->assertOk()
            ->json('roster');

        foreach ($roster as $item) {
            $this->assertNotNull($item['user']['id'] ?? null);
        }
    }
}
