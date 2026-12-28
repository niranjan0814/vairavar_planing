<?php

namespace Tests\Feature;

use App\Mail\WelcomeTemporaryPasswordMail;
use App\Models\Shop;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class ShopApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_super_admin_can_list_create_and_suspend_shops(): void
    {
        Mail::fake();

        $admin = User::where('email', 'vairavar@gmail.com')->firstOrFail();

        $this->actingAs($admin)->getJson('/api/shops')
            ->assertOk()
            ->assertJsonPath('stats.total', 1)
            ->assertJsonPath('stats.active', 1)
            ->assertJsonPath('stats.suspended', 0);

        $create = $this->actingAs($admin)->postJson('/api/shops', [
            'name' => 'Black & White Burger Lyon',
            'address' => '112 cours Charlemagne, 69002 Lyon',
            'manager_name' => 'Karim Benyahia',
            'manager_email' => 'Karim.Benyahia@Example.com',
            'manager_phone' => '06 42 18 90 34',
        ]);

        $create->assertCreated()
            ->assertJsonPath('data.name', 'Black & White Burger Lyon')
            ->assertJsonPath('data.manager.email', 'karim.benyahia@example.com')
            ->assertJsonPath('data.is_active', true);

        Mail::assertSent(WelcomeTemporaryPasswordMail::class, fn ($mail) => $mail->hasTo('karim.benyahia@example.com'));

        $shopId = $create->json('data.id');

        $this->actingAs($admin)->putJson("/api/shops/{$shopId}", [
            'is_active' => false,
        ])->assertOk()->assertJsonPath('data.is_active', false);

        $this->actingAs($admin)->getJson('/api/shops')
            ->assertOk()
            ->assertJsonPath('stats.total', 2)
            ->assertJsonPath('stats.active', 1)
            ->assertJsonPath('stats.suspended', 1);

        // Cannot delete shop that still has assigned manager
        $this->actingAs($admin)->deleteJson("/api/shops/{$shopId}")->assertUnprocessable();

        // Can delete an empty shop
        $emptyShop = Shop::create([
            'name' => 'Empty Test Shop',
            'slug' => 'empty-test-shop',
            'timezone' => 'Europe/Paris',
        ]);
        $this->actingAs($admin)->deleteJson("/api/shops/{$emptyShop->id}")->assertOk();
    }

    public function test_manager_and_staff_cannot_manage_shops(): void
    {
        $manager = User::where('email', 'ammane2026@gmail.com')->firstOrFail();
        $staff = User::where('email', 'staff1@bwburger.local')->firstOrFail();
        $shop = Shop::firstOrFail();

        $this->actingAs($manager)->getJson('/api/shops')->assertForbidden();
        $this->actingAs($manager)->putJson("/api/shops/{$shop->id}", ['is_active' => false])->assertForbidden();
        $this->actingAs($staff)->getJson('/api/shops')->assertForbidden();
    }
}
