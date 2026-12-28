<?php

namespace Tests\Feature;

use App\Models\QrToken;
use App\Models\Shift;
use App\Models\Shop;
use App\Models\User;
use Carbon\CarbonImmutable;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class TimeEntryClockRulesTest extends TestCase
{
    use RefreshDatabase;

    private Shop $shop;
    private User $staff;
    private User $manager;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);

        $this->shop = Shop::firstOrFail();
        $this->staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();
        $this->manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
    }

    private function issueToken(): string
    {
        $raw = Str::random(32);
        QrToken::create([
            'shop_id' => $this->shop->id,
            'token_hash' => hash('sha256', $raw),
            'expires_at' => now()->addMinute(),
        ]);

        return $raw;
    }

    public function test_clockin_bypass_user_cannot_clock_in(): void
    {
        $token = $this->issueToken();

        $this->actingAs($this->manager)->postJson('/api/time-entries/clock', [
            'token' => $token,
        ])->assertUnprocessable();
    }

    public function test_cannot_clock_in_without_shift_or_too_early(): void
    {
        $nowParis = CarbonImmutable::now('Europe/Paris')->setTime(9, 0);
        $this->travelTo($nowParis->utc());
        $token = $this->issueToken();

        // Day off (no shifts at all) -> blocked
        $this->actingAs($this->staff)->postJson('/api/time-entries/clock', [
            'token' => $token,
        ])->assertUnprocessable();

        // Shift starts at 17:00 (> 30 min away) -> blocked with helpful message
        Shift::create([
            'shop_id' => $this->shop->id,
            'user_id' => $this->staff->id,
            'label' => 'Fermeture',
            'start_at' => $nowParis->setTime(17, 0)->utc(),
            'end_at' => $nowParis->setTime(23, 0)->utc(),
            'status' => 'published',
        ]);

        $res = $this->actingAs($this->staff)->postJson('/api/time-entries/clock', [
            'token' => $token,
        ])->assertUnprocessable();

        $this->assertStringContainsString('16:30', $res->json('message'));
    }

    public function test_split_shift_links_to_nearest_shift_and_allows_late_clock_out(): void
    {
        $base = CarbonImmutable::now('Europe/Paris')->startOfDay();

        $morning = Shift::create([
            'shop_id' => $this->shop->id,
            'user_id' => $this->staff->id,
            'label' => 'Midi',
            'start_at' => $base->setTime(11, 30)->utc(),
            'end_at' => $base->setTime(15, 0)->utc(),
            'status' => 'published',
        ]);

        $evening = Shift::create([
            'shop_id' => $this->shop->id,
            'user_id' => $this->staff->id,
            'label' => 'Soir',
            'start_at' => $base->setTime(18, 30)->utc(),
            'end_at' => $base->setTime(22, 30)->utc(),
            'status' => 'published',
        ]);

        // Clock in at 18:10 (20 min before evening shift) -> must link to evening, NOT morning!
        $this->travelTo($base->setTime(18, 10)->utc());
        $token = $this->issueToken();

        $inRes = $this->actingAs($this->staff)->postJson('/api/time-entries/clock', [
            'token' => $token,
        ])->assertOk();

        $inRes->assertJsonPath('action', 'clock_in')
            ->assertJsonPath('data.shift_id', $evening->id);
        $this->assertNotEquals($morning->id, $inRes->json('data.shift_id'));

        // Clock out late at 23:15 (after shift end) -> must still succeed!
        $this->travelTo($base->setTime(23, 15)->utc());
        $outToken = $this->issueToken();
        $outRes = $this->actingAs($this->staff)->postJson('/api/time-entries/clock', [
            'token' => $outToken,
        ])->assertOk();

        $outRes->assertJsonPath('action', 'clock_out')
            ->assertJsonPath('data.shift_id', $evening->id);
    }
}
