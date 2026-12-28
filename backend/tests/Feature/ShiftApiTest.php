<?php

namespace Tests\Feature;

use App\Models\Shift;
use App\Models\Shop;
use App\Models\TimeEntry;
use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ShiftApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_staff_my_shifts_returns_only_own_published_shifts(): void
    {
        $shop = Shop::firstOrFail();
        $staff1 = User::where('email', 'staff1@bwburger.local')->firstOrFail();
        $staff2 = User::where('email', 'staff2@bwburger.local')->firstOrFail();

        $monday = CarbonImmutable::now('Europe/Paris')->startOfWeek(CarbonImmutable::MONDAY);

        // Staff 1 published shift
        Shift::create([
            'shop_id' => $shop->id,
            'user_id' => $staff1->id,
            'label' => 'Service du midi',
            'position' => 'Cuisine (Grill)',
            'start_at' => $monday->setTime(11, 30)->utc(),
            'end_at' => $monday->setTime(15, 0)->utc(),
            'break_minutes' => 0,
            'status' => 'published',
        ]);

        // Staff 1 draft shift (must be hidden)
        Shift::create([
            'shop_id' => $shop->id,
            'user_id' => $staff1->id,
            'label' => 'Draft shift',
            'start_at' => $monday->addDay()->setTime(11, 30)->utc(),
            'end_at' => $monday->addDay()->setTime(15, 0)->utc(),
            'status' => 'draft',
        ]);

        // Staff 2 published shift (must be hidden)
        Shift::create([
            'shop_id' => $shop->id,
            'user_id' => $staff2->id,
            'label' => 'Other staff',
            'start_at' => $monday->setTime(18, 0)->utc(),
            'end_at' => $monday->setTime(22, 0)->utc(),
            'status' => 'published',
        ]);

        $response = $this->actingAs($staff1)->getJson('/api/shifts/my');

        $response->assertOk()
            ->assertJsonCount(1, 'shifts')
            ->assertJsonPath('total_minutes', 210)
            ->assertJsonPath('shifts.0.label', 'Service du midi')
            ->assertJsonPath('shifts.0.position', 'Cuisine (Grill)');
    }

    public function test_manager_gets_france_48h_and_6day_warnings_and_overlap_blocked(): void
    {
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();
        $monday = CarbonImmutable::now('Europe/Paris')->startOfWeek(CarbonImmutable::MONDAY)->addWeek();

        // Add 7 shifts of 7.5h each (52.5h, 7 days)
        $lastResponse = null;
        for ($d = 0; $d < 7; $d++) {
            $day = $monday->addDays($d);
            $lastResponse = $this->actingAs($manager)->postJson('/api/shifts', [
                'user_id' => $staff->id,
                'label' => 'Full shift',
                'position' => 'Cuisine',
                'start_at' => $day->setTime(11, 0)->toISOString(),
                'end_at' => $day->setTime(18, 30)->toISOString(),
                'break_minutes' => 0,
                'status' => 'published',
            ]);
            $lastResponse->assertCreated();
        }

        $warningCodes = collect($lastResponse->json('warnings'))->pluck('code')->all();
        $this->assertContains('max_weekly_hours_exceeded', $warningCodes);
        $this->assertContains('max_weekly_days_exceeded', $warningCodes);

        // Overlapping shift on Monday -> 422
        $this->actingAs($manager)->postJson('/api/shifts', [
            'user_id' => $staff->id,
            'start_at' => $monday->setTime(13, 0)->toISOString(),
            'end_at' => $monday->setTime(16, 0)->toISOString(),
        ])->assertUnprocessable();
    }

    public function test_copy_and_publish_week(): void
    {
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();
        $monday = CarbonImmutable::now('Europe/Paris')->startOfWeek(CarbonImmutable::MONDAY)->addWeek();
        $sourceWeek = sprintf('%04d-W%02d', $monday->isoWeekYear, $monday->isoWeek);
        $nextMonday = $monday->addWeek();
        $targetWeek = sprintf('%04d-W%02d', $nextMonday->isoWeekYear, $nextMonday->isoWeek);

        $this->actingAs($manager)->postJson('/api/shifts', [
            'user_id' => $staff->id,
            'label' => 'Service du soir',
            'start_at' => $monday->setTime(18, 0)->toISOString(),
            'end_at' => $monday->setTime(22, 0)->toISOString(),
            'status' => 'published',
        ])->assertCreated();

        $this->actingAs($manager)->postJson('/api/shifts/copy-week', [
            'source_week' => $sourceWeek,
            'target_week' => $targetWeek,
        ])->assertOk()->assertJsonPath('copied', 1);

        // Copied shifts are draft until published
        $this->actingAs($staff)->getJson("/api/shifts/my?week={$targetWeek}")
            ->assertOk()
            ->assertJsonCount(0, 'shifts');

        $this->actingAs($manager)->postJson('/api/shifts/publish-week', [
            'week' => $targetWeek,
        ])->assertOk()->assertJsonPath('published', 1);

        $this->actingAs($staff)->getJson("/api/shifts/my?week={$targetWeek}")
            ->assertOk()
            ->assertJsonCount(1, 'shifts');
    }

    public function test_staff_cannot_create_or_list_all_shifts(): void
    {
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();

        $this->actingAs($staff)->getJson('/api/shifts')->assertForbidden();
        $this->actingAs($staff)->postJson('/api/shifts', [
            'user_id' => $staff->id,
            'start_at' => now()->toISOString(),
            'end_at' => now()->addHours(4)->toISOString(),
        ])->assertForbidden();
    }

    public function test_logical_validations_block_invalid_shifts_and_warn_overtime(): void
    {
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();
        $staff->update(['contract_hours' => 6]);
        $shop = Shop::firstOrFail();
        $tomorrow = CarbonImmutable::now('Europe/Paris')->addDay();
        $yesterday = CarbonImmutable::now('Europe/Paris')->subDay();

        // 1. clockin.bypass user (manager) blocked
        $this->actingAs($manager)->postJson('/api/shifts', [
            'user_id' => $manager->id,
            'start_at' => $tomorrow->setTime(9, 0)->toISOString(),
            'end_at' => $tomorrow->setTime(15, 0)->toISOString(),
        ])->assertUnprocessable();

        // 2. Past date blocked
        $this->actingAs($manager)->postJson('/api/shifts', [
            'user_id' => $staff->id,
            'start_at' => $yesterday->setTime(9, 0)->toISOString(),
            'end_at' => $yesterday->setTime(15, 0)->toISOString(),
        ])->assertUnprocessable();

        // 3. Break >= duration blocked
        $this->actingAs($manager)->postJson('/api/shifts', [
            'user_id' => $staff->id,
            'start_at' => $tomorrow->setTime(9, 0)->toISOString(),
            'end_at' => $tomorrow->setTime(10, 0)->toISOString(),
            'break_minutes' => 60,
        ])->assertUnprocessable();

        // 4. Duration > 14h blocked
        $this->actingAs($manager)->postJson('/api/shifts', [
            'user_id' => $staff->id,
            'start_at' => $tomorrow->setTime(8, 0)->toISOString(),
            'end_at' => $tomorrow->setTime(23, 0)->toISOString(),
        ])->assertUnprocessable();

        // 5. Valid 8h shift exceeds 6h contract -> saves with contract_hours_exceeded warning
        $created = $this->actingAs($manager)->postJson('/api/shifts', [
            'user_id' => $staff->id,
            'start_at' => $tomorrow->setTime(9, 0)->toISOString(),
            'end_at' => $tomorrow->setTime(17, 0)->toISOString(),
        ])->assertCreated();

        $codes = collect($created->json('warnings'))->pluck('code')->all();
        $this->assertContains('contract_hours_exceeded', $codes);

        // 6. Editing shift with linked time_entry blocked
        $shiftId = $created->json('data.id');
        TimeEntry::create([
            'shop_id' => $shop->id,
            'user_id' => $staff->id,
            'shift_id' => $shiftId,
            'clock_in_at' => $tomorrow->setTime(9, 0)->utc(),
            'status' => 'pending',
        ]);

        $this->actingAs($manager)->putJson("/api/shifts/{$shiftId}", [
            'end_at' => $tomorrow->setTime(18, 0)->toISOString(),
        ])->assertUnprocessable();

        // 7. Copy into fully past week blocked
        $lastWeek = CarbonImmutable::now('Europe/Paris')->subWeeks(2);
        $pastTarget = CarbonImmutable::now('Europe/Paris')->subWeek();
        $this->actingAs($manager)->postJson('/api/shifts/copy-week', [
            'source_week' => sprintf('%04d-W%02d', $lastWeek->isoWeekYear, $lastWeek->isoWeek),
            'target_week' => sprintf('%04d-W%02d', $pastTarget->isoWeekYear, $pastTarget->isoWeek),
        ])->assertUnprocessable();

        // 8. Inactive user blocked
        $staff2 = User::where('email', 'staff2@bwburger.local')->firstOrFail();
        $staff2->update(['is_active' => false]);
        $this->actingAs($manager)->postJson('/api/shifts', [
            'user_id' => $staff2->id,
            'start_at' => $tomorrow->setTime(9, 0)->toISOString(),
            'end_at' => $tomorrow->setTime(13, 0)->toISOString(),
        ])->assertUnprocessable();

        // 9. Suspended shop blocked
        $shop->update(['is_active' => false]);
        $this->actingAs($manager)->postJson('/api/shifts', [
            'user_id' => $staff->id,
            'start_at' => $tomorrow->addDay()->setTime(9, 0)->toISOString(),
            'end_at' => $tomorrow->addDay()->setTime(13, 0)->toISOString(),
        ])->assertUnprocessable();
    }
}
