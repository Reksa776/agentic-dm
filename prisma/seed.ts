/**
 * AI Marketing Lab — demo seed (Tahap 1)
 *
 * Idempotent: every record has a deterministic id or natural unique key, so
 * `npm run db:seed` can be run repeatedly without duplicating demo data.
 *
 * All tokens and image URLs here are placeholders. Rotate real credentials
 * (encrypted at the application layer) before connecting a publishing account.
 */
import {
  CampaignFormat,
  CampaignStatus,
  ClientRole,
  Prisma,
  PrismaClient,
  SocialPlatform,
} from "@prisma/client";
import { hashPassword } from "../src/lib/auth/password";

const prisma = new PrismaClient();

type Json = Prisma.InputJsonValue;

type SeedSlide = {
  slideNumber: number;
  headline: string;
  bodyText: string;
  visualPrompt: string;
  rawBackgroundUrl?: string;
  finalRenderedUrl?: string;
};

type SeedCampaign = {
  id: string;
  briefPrompt: string;
  format: CampaignFormat;
  status: CampaignStatus;
  scheduledAt?: Date;
  publishedAt?: Date;
  caption?: string;
  hashtags?: Json;
  researchData?: Json;
  agentLogs: Json;
  qaScore?: number;
  qaRevisionCount?: number;
  externalPostId?: string;
  slides: SeedSlide[];
};

type SeedPattern = {
  id: string;
  patternSummary: string;
  metricHighlight: string;
  sourceCampaignId?: string;
};

type SeedSocialAccount = {
  id: string;
  platform: SocialPlatform;
  accountName: string;
  platformAccountId?: string;
  encryptedAccessToken: string;
  tokenExpiresAt?: Date;
  isActive: boolean;
};

type SeedClient = {
  id: string;
  slug: string;
  name: string;
  industry: string;
  logoUrl?: string;
  primaryColor: string;
  secondaryColor: string;
  fontFamily: string;
  toneOfVoice: string;
  targetAudience: string;
  bannedWords: string[];
  products: Json;
  socialAccounts: SeedSocialAccount[];
  campaigns: SeedCampaign[];
  patterns: SeedPattern[];
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

const daysFromNow = (days: number) =>
  new Date(Date.now() + days * 86_400_000);

const img = (photoId: string) =>
  `https://images.unsplash.com/${photoId}?auto=format&fit=crop&w=1080&q=80`;

// ---------------------------------------------------------------------------
// Client 1 — Nusa Kopi Roastery
// ---------------------------------------------------------------------------

const nusaKopi: SeedClient = {
  id: "cl_nusa_kopi",
  slug: "nusa-kopi",
  name: "Nusa Kopi Roastery",
  industry: "Specialty Coffee & Roastery",
  primaryColor: "#2E1A12",
  secondaryColor: "#D9A066",
  fontFamily: "Plus Jakarta Sans",
  toneOfVoice:
    "Hangat, jujur, dan edukatif. Bicara seperti barista senior yang mengajak pelanggan duduk dan mengobrol, bukan seperti brand yang berteriak jualan. Selalu utamakan cerita asal-usul biji, proses seduh, dan pengalaman rasa.",
  targetAudience:
    "Profesional muda 23–35 tahun di Jakarta dan Bandung yang menikmati specialty coffee, peduli kualitas biji lokal, dan mencari ritual pagi yang tenang di sela pekerjaan.",
  bannedWords: [
    "murah banget",
    "obral",
    "diskon gila",
    "paling enak sedunia",
    "klaim kesehatan",
    "penyembuh",
    "no.1 tanpa bukti",
  ],
  products: [
    {
      name: "Gayo Wine Process 200g",
      description:
        "Arabika Gayo dengan proses wine 72 jam. Notes blackcurrant, dark chocolate, dan brown sugar.",
      priceIdr: 145000,
      isHero: true,
    },
    {
      name: "Cold Brew Botol 250ml",
      description:
        "Diseduh dingin 18 jam. Rendah asam, notes caramel dan almond.",
      priceIdr: 38000,
      isHero: true,
    },
    {
      name: "Ngopi Pagi Bundle",
      description:
        "Gayo 200g + dripper keramik + 20 filter. Untuk ritual seduh di rumah.",
      priceIdr: 249000,
      isHero: false,
    },
  ],
  socialAccounts: [
    {
      id: "soc_nusa_ig",
      platform: SocialPlatform.INSTAGRAM,
      accountName: "nusakopi.id",
      platformAccountId: "17841400000000001",
      encryptedAccessToken: "v1:seed-only:rotate-before-use:nusa-kopi-ig",
      tokenExpiresAt: daysFromNow(90),
      isActive: true,
    },
    {
      id: "soc_nusa_tiktok",
      platform: SocialPlatform.TIKTOK,
      accountName: "nusakopi.id",
      platformAccountId: "7000000000000000001",
      encryptedAccessToken: "v1:seed-only:rotate-before-use:nusa-kopi-tt",
      tokenExpiresAt: daysFromNow(90),
      isActive: true,
    },
  ],
  campaigns: [
    {
      id: "cmp_nusa_gayo_origin",
      briefPrompt:
        "Buat carousel edukasi tentang perjalanan biji Gayo Wine Process dari kebun sampai cangkir. Tonjolkan proses wine dan profil rasanya, bukan diskon.",
      format: CampaignFormat.IG_CAROUSEL,
      status: CampaignStatus.PUBLISHED,
      scheduledAt: daysAgo(12),
      publishedAt: daysAgo(12),
      caption:
        "Setiap cangkir Gayo punya cerita yang dimulai jauh sebelum air panas menyentuh bubuk kopi. 🌱\n\nDi ketinggian 1.400 mdpl, petani di Takengon memetik cherry satu per satu hanya saat matang sempurna. Setelah itu, 72 jam fermentasi wine membentuk karakter blackcurrant dan dark chocolate yang khas.\n\nGeser untuk melihat perjalanan biji ini — dari kebun, tangki fermentasi, sampai ritual pagi kamu.\n\nGayo Wine Process 200g tersedia lewat tautan di bio.",
      hashtags: [
        "#NusaKopi",
        "#SpecialtyCoffeeIndonesia",
        "#KopiGayo",
        "#SingleOrigin",
        "#RitualPagi",
        "#KopiLokal",
      ],
      researchData: {
        source: "seed",
        trends: [
          {
            topic: "Single origin traceability",
            momentum: "+38% / 30 hari",
            angle: "Cerita asal-usul biji dan petani",
          },
          {
            topic: "Manual brew ritual",
            momentum: "+21% / 30 hari",
            angle: "Ritual pagi yang tenang",
          },
        ],
        suggestedHashtags: ["#KopiGayo", "#ManualBrew", "#CoffeeRitual"],
      },
      agentLogs: [
        {
          at: minutesAgo(17_320),
          agent: "STRATEGIST",
          type: "INFO",
          message:
            "Brand DNA dimuat: 3 produk, 7 banned words, 2 winning patterns.",
        },
        {
          at: minutesAgo(17_314),
          agent: "STRATEGIST",
          type: "INFO",
          message:
            "Tren 'single origin traceability' naik 38%. Sudut cerita: perjalanan biji Gayo dari kebun ke cangkir.",
        },
        {
          at: minutesAgo(17_300),
          agent: "COPYWRITER",
          type: "SUCCESS",
          message:
            "Draft 4 slide selesai. Hook angka ketinggian '1.400 mdpl' dipilih untuk stop-rate.",
        },
        {
          at: minutesAgo(17_288),
          agent: "VISUAL",
          type: "SUCCESS",
          message:
            "4 background sinematik dihasilkan, lalu dikomposit dengan warna #2E1A12 dan logo klien.",
        },
        {
          at: minutesAgo(17_280),
          agent: "CRITIC",
          type: "SUCCESS",
          message:
            "Brand Fit 9.2/10. Tidak ada banned words. Kontras teks lulus (6.4:1). Nada sesuai.",
        },
        {
          at: minutesAgo(17_270),
          agent: "PUBLISHER",
          type: "SUCCESS",
          message:
            "Dipublikasikan ke Instagram @nusakopi.id (seed_ig_1800000001).",
        },
      ],
      qaScore: 9.2,
      qaRevisionCount: 1,
      externalPostId: "seed_ig_1800000001",
      slides: [
        {
          slideNumber: 1,
          headline: "Dari 1.400 mdpl,",
          bodyText:
            "Cherry Gayo dipetik satu per satu, hanya yang matang sempurna.",
          visualPrompt:
            "Cinematic close-up of ripe coffee cherries on a branch at golden hour in the Gayo highlands, shallow depth of field, warm earthy tones, no text",
          rawBackgroundUrl: img("photo-1447933601403-0c6688de566e"),
          finalRenderedUrl: img("photo-1447933601403-0c6688de566e"),
        },
        {
          slideNumber: 2,
          headline: "72 jam fermentasi.",
          bodyText:
            "Proses wine menghadirkan blackcurrant dan dark chocolate di cangkir.",
          visualPrompt:
            "Coffee fermentation tanks in a clean micro-roastery, warm side light, documentary photography, rich brown palette, no text",
          rawBackgroundUrl: img("photo-1495474472287-4d71bcdd2085"),
          finalRenderedUrl: img("photo-1495474472287-4d71bcdd2085"),
        },
        {
          slideNumber: 3,
          headline: "Disangrai ringan.",
          bodyText:
            "Profil roast yang menjaga karakter buah tetap hidup dan seimbang.",
          visualPrompt:
            "Freshly roasted coffee beans tumbling in a drum roaster, warm highlights, dark moody background, macro detail, no text",
          rawBackgroundUrl: img("photo-1442512595331-e89e73853f31"),
          finalRenderedUrl: img("photo-1442512595331-e89e73853f31"),
        },
        {
          slideNumber: 4,
          headline: "Sampai cangkirmu.",
          bodyText:
            "Seduh 1:15, tuang perlahan. Ritual pagi dimulai dari sini.",
          visualPrompt:
            "Hand pouring hot water over a V60 dripper into a ceramic cup, steam in morning light, cozy wooden table, no text",
          rawBackgroundUrl: img("photo-1509042239860-f550ce710b93"),
          finalRenderedUrl: img("photo-1509042239860-f550ce710b93"),
        },
      ],
    },
    {
      id: "cmp_nusa_single_ritual",
      briefPrompt:
        "Single post untuk memperkenalkan Ngopi Pagi Bundle sebagai ritual seduh di rumah. Hindari bahasa hard-sell.",
      format: CampaignFormat.SINGLE_POST,
      status: CampaignStatus.QA_REVIEW,
      scheduledAt: daysFromNow(2),
      caption:
        "Pagi tidak harus terburu-buru. ☕\n\nDengan Ngopi Pagi Bundle, kamu bisa menyeduh Gayo Wine Process di rumah: 15 gram biji, 225 ml air, dan tiga menit yang benar-benar milikmu.\n\nBiji, dripper keramik, dan filter sudah satu paket. Tinggal pilih lagu dan mulai menuang.",
      hashtags: ["#NusaKopi", "#NgopiPagi", "#ManualBrew", "#KopiGayo"],
      researchData: {
        source: "seed",
        trends: [
          {
            topic: "Slow morning routine",
            momentum: "+17% / 30 hari",
            angle: "Ritual pagi tanpa distraksi",
          },
        ],
      },
      agentLogs: [
        {
          at: minutesAgo(26),
          agent: "STRATEGIST",
          type: "INFO",
          message:
            "Format single post dipilih. Winning pattern 'ritual pagi' dipakai sebagai acuan struktur.",
        },
        {
          at: minutesAgo(20),
          agent: "COPYWRITER",
          type: "WARNING",
          message:
            "Draft pertama memakai frasa 'paling enak sedunia' dan 'murah banget'.",
        },
        {
          at: minutesAgo(18),
          agent: "CRITIC",
          type: "WARNING",
          message:
            "2 banned words terdeteksi. Revisi otomatis 1/2: kedua frasa diganti dengan bahasa pengalaman rasa.",
        },
        {
          at: minutesAgo(9),
          agent: "VISUAL",
          type: "SUCCESS",
          message:
            "Background dan komposit selesai. Rasio kontras headline 4.9:1.",
        },
        {
          at: minutesAgo(4),
          agent: "CRITIC",
          type: "INFO",
          message:
            "Brand Fit 7.8/10 — menunggu keputusan manusia sebelum dijadwalkan.",
        },
      ],
      qaScore: 7.8,
      qaRevisionCount: 2,
      slides: [
        {
          slideNumber: 1,
          headline: "Tiga menit untuk dirimu.",
          bodyText:
            "Ngopi Pagi Bundle: biji Gayo, dripper keramik, dan filter dalam satu paket.",
          visualPrompt:
            "Overhead flat lay of a coffee brewing kit on a warm wooden table, ceramic dripper, coffee beans, morning window light, editorial style, no text",
          rawBackgroundUrl: img("photo-1495474472287-4d71bcdd2085"),
        },
      ],
    },
  ],
  patterns: [
    {
      id: "wp_nusa_origin_story",
      patternSummary:
        "Carousel asal-usul biji dengan 4 babak (ketinggian → fermentasi → roast → seduh) mempertahankan penonton sampai slide akhir. Hook berupa angka konkret ('1.400 mdpl') meningkatkan stop-rate.",
      metricHighlight: "Save rate 3,8× rata-rata • Completion 71%",
      sourceCampaignId: "cmp_nusa_gayo_origin",
    },
    {
      id: "wp_nusa_slow_morning",
      patternSummary:
        "Post ritual pagi menampilkan produk di meja kerja nyata, bukan studio. Nada tenang dan instruksi seduh singkat mendorong save dan profile visit.",
      metricHighlight: "Saves +212% • Profile visits +64%",
    },
  ],
};

// ---------------------------------------------------------------------------
// Client 2 — Lumi Skin Lab
// ---------------------------------------------------------------------------

const lumiSkin: SeedClient = {
  id: "cl_lumi_skin",
  slug: "lumi-skin",
  name: "Lumi Skin Lab",
  industry: "Clean Skincare & Dermocosmetics",
  primaryColor: "#1F3A34",
  secondaryColor: "#DCE8E2",
  fontFamily: "Instrument Sans",
  toneOfVoice:
    "Tenang, presisi, dan transparan. Menjelaskan bahan aktif dengan bahasa manusia, tanpa klaim berlebihan atau janji instan. Selalu menyertakan konteks pemakaian dan peringatan yang relevan.",
  targetAudience:
    "Perempuan 25–40 tahun di kota besar dengan kulit sensitif, melek ingredients, dan lebih percaya pada penjelasan dermatologis daripada tren viral.",
  bannedWords: [
    "menyembuhkan",
    "instan",
    "100% aman untuk semua",
    "whitening permanen",
    "tanpa efek samping",
    "detox kulit",
    "paling ampuh",
  ],
  products: [
    {
      name: "Barrier Repair Moisturizer 50ml",
      description:
        "Ceramide NP, panthenol, dan squalane untuk memperkuat skin barrier.",
      priceIdr: 189000,
      isHero: true,
    },
    {
      name: "Gentle Amino Cleanser 150ml",
      description:
        "Surfaktan amino acid dengan pH 5.5, tidak meninggalkan rasa kencang.",
      priceIdr: 129000,
      isHero: false,
    },
    {
      name: "Niacinamide 5% Serum 30ml",
      description:
        "Niacinamide 5% dan zinc PCA untuk membantu tampilan pori dan minyak berlebih.",
      priceIdr: 159000,
      isHero: true,
    },
  ],
  socialAccounts: [
    {
      id: "soc_lumi_ig",
      platform: SocialPlatform.INSTAGRAM,
      accountName: "lumiskin.id",
      platformAccountId: "17841400000000002",
      encryptedAccessToken: "v1:seed-only:rotate-before-use:lumi-skin-ig",
      tokenExpiresAt: daysFromNow(90),
      isActive: true,
    },
    {
      id: "soc_lumi_linkedin",
      platform: SocialPlatform.LINKEDIN,
      accountName: "Lumi Skin Lab",
      platformAccountId: "urn:li:organization:90000002",
      encryptedAccessToken: "v1:seed-only:rotate-before-use:lumi-skin-li",
      tokenExpiresAt: daysFromNow(60),
      isActive: true,
    },
  ],
  campaigns: [
    {
      id: "cmp_lumi_barrier_edu",
      briefPrompt:
        "Carousel edukasi: kenapa kulit sensitif tetap bisa memakai niacinamide. Jelaskan dosis, cara pemakaian, dan tanda yang perlu dihentikan.",
      format: CampaignFormat.IG_CAROUSEL,
      status: CampaignStatus.PUBLISHED,
      scheduledAt: daysAgo(7),
      publishedAt: daysAgo(7),
      caption:
        "Kulit sensitif bukan berarti tidak bisa memakai bahan aktif. Yang berubah adalah cara memulainya. 🌿\n\nNiacinamide 5% bekerja membantu tampilan pori dan minyak berlebih. Kuncinya: dosis yang cukup, frekuensi bertahap, dan skin barrier yang siap.\n\nGeser untuk panduan singkatnya — termasuk tanda kapan kamu perlu berhenti dan konsultasi.\n\nSimpan untuk pemakaian minggu ini.",
      hashtags: [
        "#LumiSkinLab",
        "#SkinBarrier",
        "#Niacinamide",
        "#KulitSensitif",
        "#SkincareEdukasi",
        "#IngredientCheck",
      ],
      researchData: {
        source: "seed",
        trends: [
          {
            topic: "Barrier-first skincare",
            momentum: "+44% / 30 hari",
            angle: "Perkuat barrier sebelum aktif",
          },
          {
            topic: "Ingredient literacy",
            momentum: "+29% / 30 hari",
            angle: "Dosis dan cara pakai, bukan klaim ajaib",
          },
        ],
        suggestedHashtags: ["#SkinBarrier", "#Niacinamide", "#SkincareEdukasi"],
      },
      agentLogs: [
        {
          at: minutesAgo(10_100),
          agent: "STRATEGIST",
          type: "INFO",
          message:
            "Brand DNA dimuat: 3 produk, 7 banned words, 2 winning patterns. Nada: edukatif tanpa klaim medis.",
        },
        {
          at: minutesAgo(10_090),
          agent: "STRATEGIST",
          type: "INFO",
          message:
            "Tren 'barrier-first skincare' menjadi sudut utama. Mitos 'niacinamide bikin purging' diangkat sebagai hook.",
        },
        {
          at: minutesAgo(10_070),
          agent: "COPYWRITER",
          type: "SUCCESS",
          message:
            "Draft 4 slide dengan disclaimer konsultasi selesai. Tidak ada klaim permanen.",
        },
        {
          at: minutesAgo(10_050),
          agent: "VISUAL",
          type: "SUCCESS",
          message:
            "4 visual pastel-ilmiah dibuat dengan warna #1F3A34 / #DCE8E2 dan tipografi Instrument Sans.",
        },
        {
          at: minutesAgo(10_040),
          agent: "CRITIC",
          type: "SUCCESS",
          message:
            "Brand Fit 9.5/10. Dosis disebut eksplisit, tidak ada banned words, kontras 7.1:1.",
        },
        {
          at: minutesAgo(10_020),
          agent: "PUBLISHER",
          type: "SUCCESS",
          message:
            "Dipublikasikan ke Instagram @lumiskin.id (seed_ig_1800000002).",
        },
      ],
      qaScore: 9.5,
      qaRevisionCount: 0,
      externalPostId: "seed_ig_1800000002",
      slides: [
        {
          slideNumber: 1,
          headline: "Sensitif, bukan berarti stop.",
          bodyText:
            "Kulit sensitif tetap bisa memakai niacinamide — dengan dosis dan urutan yang tepat.",
          visualPrompt:
            "Minimalist skincare editorial still life with a frosted serum bottle on soft sage background, clean natural light, calm clinical aesthetic, no text",
          rawBackgroundUrl: img("photo-1556228578-8c89e6adf883"),
          finalRenderedUrl: img("photo-1556228578-8c89e6adf883"),
        },
        {
          slideNumber: 2,
          headline: "Mulai dari 5%.",
          bodyText:
            "Dosis efektif yang lembut. Pakai 2–3 malam per minggu, bukan setiap hari di awal.",
          visualPrompt:
            "Close-up of serum texture droplet on a glass surface, sage and cream palette, soft shadows, macro photography, no text",
          rawBackgroundUrl: img("photo-1571781926291-c477ebfd024b"),
          finalRenderedUrl: img("photo-1571781926291-c477ebfd024b"),
        },
        {
          slideNumber: 3,
          headline: "Barrier dulu.",
          bodyText:
            "Lapisi dengan pelembap ceramide. Jangan digabung dengan eksfoliasi asam di malam yang sama.",
          visualPrompt:
            "Hand applying moisturizer beside a ceramic dish, soft green towels, calm spa-like bathroom, natural light, no text",
          rawBackgroundUrl: img("photo-1598440947619-2c35fc9aa908"),
          finalRenderedUrl: img("photo-1598440947619-2c35fc9aa908"),
        },
        {
          slideNumber: 4,
          headline: "Kenali tandanya.",
          bodyText:
            "Jika terasa perih menetap atau memerah, hentikan dulu dan konsultasi ke dokter kulit.",
          visualPrompt:
            "Flat lay of skincare routine with serum, moisturizer, and a small notebook, muted sage palette, editorial top-down, no text",
          rawBackgroundUrl: img("photo-1620916566398-39f1143ab7be"),
          finalRenderedUrl: img("photo-1620916566398-39f1143ab7be"),
        },
      ],
    },
    {
      id: "cmp_lumi_tiktok_mitos",
      briefPrompt:
        "Script TikTok 20 detik membongkar mitos 'niacinamide bikin purging'. Gaya tenang, cepat, tanpa fearmongering.",
      format: CampaignFormat.TIKTOK_REELS_SCRIPT,
      status: CampaignStatus.READY,
      scheduledAt: daysFromNow(3),
      caption:
        "Purging atau irritation? Bedanya penting. 🌿\n\nNiacinamide bukan eksfoliator, jadi ‘purging’ setelah memakainya perlu dicurigai sebagai iritasi. Mulai dari 5%, 2–3 malam per minggu, dan lapisi pelembap barrier.",
      hashtags: [
        "#LumiSkinLab",
        "#Niacinamide",
        "#KulitSensitif",
        "#SkincareMyths",
      ],
      researchData: {
        source: "seed",
        trends: [
          {
            topic: "Skincare myth busting",
            momentum: "+52% / 30 hari",
            angle: "Mitos viral vs penjelasan bahan",
          },
        ],
      },
      agentLogs: [
        {
          at: minutesAgo(48),
          agent: "STRATEGIST",
          type: "INFO",
          message:
            "Format TikTok/Reels dipilih. Hook 2 detik: 'Niacinamide nggak bikin purging.'",
        },
        {
          at: minutesAgo(41),
          agent: "COPYWRITER",
          type: "SUCCESS",
          message:
            "Script 3 beat selesai: mitos → penjelasan → langkah aman. Durasi estimasi 22 detik.",
        },
        {
          at: minutesAgo(33),
          agent: "CRITIC",
          type: "SUCCESS",
          message:
            "Brand Fit 8.7/10. Tidak ada klaim berlebihan; disclaimer konsultasi ada di caption.",
        },
        {
          at: minutesAgo(29),
          agent: "CRITIC",
          type: "INFO",
          message: "Siap untuk review manusia dan penjadwalan.",
        },
      ],
      qaScore: 8.7,
      qaRevisionCount: 1,
      slides: [
        {
          slideNumber: 1,
          headline: "Hook (0–2 detik)",
          bodyText:
            "“Niacinamide nggak bikin purging.” Tatap kamera, tunjukkan botol serum.",
          visualPrompt:
            "Creator holding a frosted serum bottle close to camera, sage green backdrop, soft ring light, vertical video frame, no text",
        },
        {
          slideNumber: 2,
          headline: "Penjelasan (2–14 detik)",
          bodyText:
            "Niacinamide bukan eksfoliator. Kalau muncul jerawat baru, itu lebih mungkin iritasi atau purging dari produk lain. Cek rutinitasmu.",
          visualPrompt:
            "Split-screen close-up of serum texture and a calm creator speaking to camera, muted green and cream colors, vertical video frame, no text",
        },
        {
          slideNumber: 3,
          headline: "Langkah aman (14–22 detik)",
          bodyText:
            "Mulai 5%, 2–3 malam per minggu, selalu pakai pelembap barrier. Kalau perih menetap, stop dan konsultasi.",
          visualPrompt:
            "Simple routine flat lay with serum, moisturizer, and calendar, soft natural light, vertical video frame, no text",
        },
      ],
    },
  ],
  patterns: [
    {
      id: "wp_lumi_ingredient_edu",
      patternSummary:
        "Carousel edukasi 'bahan aktif + dosis + cara pakai + tanda berhenti' membangun kepercayaan. Slide disclaimer di akhir meningkatkan share dan save.",
      metricHighlight: "Saves +286% • Share 2,1× rata-rata",
      sourceCampaignId: "cmp_lumi_barrier_edu",
    },
    {
      id: "wp_lumi_myth_hook",
      patternSummary:
        "Video pendek yang dibuka dengan mitos viral lalu dijawab tenang menghasilkan watch time tinggi, tanpa memakai bahasa menakut-nakuti.",
      metricHighlight: "Watch time 68% • Follows +410",
    },
  ],
};

const clients: SeedClient[] = [nusaKopi, lumiSkin];

// ---------------------------------------------------------------------------
// Seed routines
// ---------------------------------------------------------------------------

async function seedClient(seed: SeedClient) {
  const {
    id,
    socialAccounts,
    campaigns,
    patterns,
    ...clientProfile
  } = seed;

  const client = await prisma.client.upsert({
    where: { slug: seed.slug },
    update: clientProfile,
    create: { id, ...clientProfile },
  });

  for (const account of socialAccounts) {
    const { id: accountId, ...accountData } = account;

    await prisma.socialAccount.upsert({
      where: {
        clientId_platform_accountName: {
          clientId: client.id,
          platform: account.platform,
          accountName: account.accountName,
        },
      },
      update: { ...accountData, clientId: client.id },
      create: { id: accountId, clientId: client.id, ...accountData },
    });
  }

  for (const campaign of campaigns) {
    const { id: campaignId, slides, ...campaignData } = campaign;

    await prisma.campaign.upsert({
      where: { id: campaignId },
      update: { ...campaignData, clientId: client.id },
      create: { id: campaignId, clientId: client.id, ...campaignData },
    });

    for (const slide of slides) {
      const { slideNumber, ...slideData } = slide;

      await prisma.campaignSlide.upsert({
        where: {
          campaignId_slideNumber: { campaignId, slideNumber },
        },
        update: slideData,
        create: { campaignId, slideNumber, ...slideData },
      });
    }

    // Keep reruns clean if a fixture shrinks.
    await prisma.campaignSlide.deleteMany({
      where: { campaignId, slideNumber: { gt: slides.length } },
    });
  }

  for (const pattern of patterns) {
    const { id: patternId, ...patternData } = pattern;

    await prisma.winningPattern.upsert({
      where: { id: patternId },
      update: { ...patternData, clientId: client.id },
      create: { id: patternId, clientId: client.id, ...patternData },
    });
  }

  console.log(
    `  ✓ ${client.name} — ${socialAccounts.length} akun sosial, ${campaigns.length} campaign, ${patterns.length} winning pattern`,
  );
}

// ---------------------------------------------------------------------------
// Demo users (Tahap 6)
// ---------------------------------------------------------------------------

type SeedUser = {
  id: string;
  email: string;
  name: string;
  password: string;
  memberships: Array<{ slug: string; role: ClientRole }>;
};

const demoUsers: SeedUser[] = [
  {
    id: "usr_admin_agencylab",
    email: "admin@agencylab.local",
    name: "Admin Agency Lab",
    password: "Admin123!",
    memberships: [
      { slug: "nusa-kopi", role: ClientRole.OWNER },
      { slug: "lumi-skin", role: ClientRole.OWNER },
    ],
  },
  {
    id: "usr_kopi_agencylab",
    email: "kopi@agencylab.local",
    name: "Tim Nusa Kopi",
    password: "Kopi123!",
    memberships: [{ slug: "nusa-kopi", role: ClientRole.MEMBER }],
  },
];

async function seedDemoUsers() {
  for (const demo of demoUsers) {
    const passwordHash = await hashPassword(demo.password);

    const user = await prisma.user.upsert({
      where: { email: demo.email },
      update: { name: demo.name, passwordHash },
      create: {
        id: demo.id,
        email: demo.email,
        name: demo.name,
        passwordHash,
      },
      select: { id: true },
    });

    for (const membership of demo.memberships) {
      const client = await prisma.client.findUnique({
        where: { slug: membership.slug },
        select: { id: true },
      });

      if (!client) {
        throw new Error(`Client seed "${membership.slug}" tidak ditemukan`);
      }

      await prisma.clientMember.upsert({
        where: {
          userId_clientId: { userId: user.id, clientId: client.id },
        },
        update: { role: membership.role },
        create: {
          userId: user.id,
          clientId: client.id,
          role: membership.role,
        },
      });
    }
  }

  console.log(
    `  ✓ ${demoUsers.length} user demo (admin: 2 klien, kopi: 1 klien)`,
  );
}

async function main() {
  console.log("Seeding AI Marketing Lab demo data...\n");

  for (const client of clients) {
    await seedClient(client);
  }

  await seedDemoUsers();

  const [clientCount, campaignCount, slideCount, patternCount, userCount] =
    await Promise.all([
      prisma.client.count(),
      prisma.campaign.count(),
      prisma.campaignSlide.count(),
      prisma.winningPattern.count(),
      prisma.user.count(),
    ]);

  console.log(
    `\nSelesai: ${clientCount} klien, ${campaignCount} campaign, ${slideCount} slide, ${patternCount} winning pattern, ${userCount} user.`,
  );
  console.log("Buka Prisma Studio: npm run db:studio");
}

main()
  .catch((error) => {
    console.error("\nSeed gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
