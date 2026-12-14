/**
 * Deterministic deliverable builder.
 *
 * Used by both the Debate Triad and the solo/pair teams when no LLM key is
 * configured, so a full sprint still produces concrete, brand-grounded work.
 * Every text is derived from Brand DNA and the CEO directive — nothing is
 * invented beyond the product catalogue the client already provided.
 */
import type { ClientContext } from "../context";
import { pickProduct } from "../brand-rules";
import type { TeamDefinition } from "./roster";
import type { Deliverable } from "./schemas";

function clip(value: string, max: number): string {
  const text = value.trim();
  if (text.length <= max) return text;
  const sliced = text.slice(0, Math.max(1, max - 1));
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export function firstSentence(value: string, max = 200): string {
  const sentence = value.split(/(?<=[.!?])\s+/)[0]?.trim() || value.trim();
  return clip(sentence, max);
}

function hashtagsFor(ctx: ClientContext): string {
  const brand = ctx.client.name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join("");
  return [`#${brand}`, "#BrandStory", "#Rekomendasi"].filter((tag) => tag.length > 1).join(" ");
}

export function buildFallbackDeliverables(args: {
  team: TeamDefinition;
  ctx: ClientContext;
  title: string;
  directive: string;
}): Deliverable[] {
  const { team, ctx, title, directive } = args;
  const product = pickProduct(ctx.client.products, directive);
  const audience = firstSentence(ctx.client.targetAudience, 180);
  const tone = firstSentence(ctx.client.toneOfVoice, 140);
  const price = product.priceIdr
    ? `Rp${product.priceIdr.toLocaleString("id-ID")}`
    : "harga sesuai etalase";
  const detail = firstSentence(
    product.description || "nilai utama yang ditawarkan brand",
    200,
  );
  const metric = team.metricFocus;

  switch (team.deliverableType) {
    case "CONTENT_CONCEPT":
      return [
        {
          type: "CONTENT_CONCEPT",
          title: clip(`Konsep konten — ${title}`, 200),
          summary: clip(
            `Sudut kampanye ${product.name} untuk ${audience}.`,
            2_000,
          ),
          body: [
            `ANGLE: ${title}`,
            `HOOK: "${clip(firstSentence(detail, 90), 120)}"`,
            "",
            "ALUR 4 SLIDE",
            `1. Pembuka — tampilkan ${product.name} dalam konteks nyata audiens.`,
            `2. Konteks — jelaskan alasan di balik produk: ${detail}`,
            "3. Bukti — tunjukkan proses, bahan, atau momen pemakaian; tanpa klaim berlebihan.",
            "4. CTA — satu ajakan jelas ke tautan bio.",
            "",
            `CATATAN BRAND: nada ${tone}. Warna aksen mengikuti Brand DNA.`,
          ].join("\n"),
          metric,
        },
      ];

    case "ANALYSIS":
      return [
        {
          type: "ANALYSIS",
          title: clip(`Analisis — ${title}`, 200),
          summary: clip(
            `Prioritas perbaikan berdasarkan ${title.toLowerCase()} untuk ${product.name}.`,
            2_000,
          ),
          body: [
            "TEMUAN UTAMA",
            `- ${title} menyentuh langsung ${metric}.`,
            `- Audiens: ${audience}.`,
            `- Produk yang paling relevan: ${product.name} (${price}).`,
            "",
            "IMPLIKASI",
            "- Konten yang menjelaskan proses dan alasan cenderung lebih dipercaya daripada klaim jualan.",
            "- Perbaikan harus bisa dieksekusi dalam satu sprint, bukan proyek besar.",
            "",
            "AKSI MINGGU INI",
            "1. Uji satu variabel utama pada konten/etalase berikutnya.",
            "2. Catat baseline metrik sebelum perubahan.",
            "3. Evaluasi setelah 7 hari dan simpan pola yang menang.",
            "",
            "BATAS DATA: metrik historis terbatas pada data yang ada di Winning Vault; angka final perlu diverifikasi setelah sync analytics.",
          ].join("\n"),
          metric,
        },
      ];

    case "SCRIPT":
      return [
        {
          type: "SCRIPT",
          title: clip(`Script — ${title}`, 200),
          summary: clip(
            `Script 20 detik untuk ${product.name} dengan hook "${title}".`,
            2_000,
          ),
          body: [
            `HOOK (0–3 detik): "${clip(title, 110)}" — tampilkan ${product.name} di frame pertama.`,
            `ISI (3–15 detik): ${detail}`,
            "CTA (15–20 detik): satu ajakan spesifik — simpan video atau buka tautan bio.",
            "",
            `VISUAL: handheld vertikal, cahaya natural, palet ${ctx.client.primaryColor} / ${ctx.client.secondaryColor}.`,
            "TANPA teks penuh layar; sisakan ruang untuk caption platform.",
          ].join("\n"),
          metric,
        },
      ];

    case "CAPTION":
      return [
        {
          type: "CAPTION",
          title: clip(`Caption siap tayang — ${title}`, 200),
          summary: clip(`Caption + CTA + hashtag untuk ${product.name}.`, 2_000),
          body: [
            `${clip(firstSentence(detail, 140), 200)}`,
            "",
            `${title}. Kami ingin kamu mengenalnya lebih dekat, bukan hanya dari klaim di kemasan.`,
            "",
            `${product.name} — ${price}. Detail lengkapnya ada di tautan bio.`,
            "",
            hashtagsFor(ctx),
          ].join("\n"),
          metric,
        },
      ];

    case "UPLOAD_PLAN":
      return [
        {
          type: "UPLOAD_PLAN",
          title: clip(`Rencana unggah — ${title}`, 200),
          summary: clip(
            `Checklist aset dan jadwal tayang untuk ${product.name}.`,
            2_000,
          ),
          body: [
            "ASET",
            "- Slide PNG 1080×1350 hasil render Satori (bukan screenshot).",
            "- Caption final + 5–8 hashtag dari Copywriter.",
            "- Cek ulang warna dan font terhadap Brand DNA.",
            "",
            "JADWAL",
            "- H+0: render dan QA visual.",
            "- H+1: preview ke WhatsApp untuk review CEO.",
            "- H+2: tayang pada jam ramai audiens (default 19.00 WIB).",
            "",
            "GERBANG ACC: publish hanya dijalankan setelah CEO menekan ACC. Tanpa ACC, status tetap READY.",
            "",
            `TUJUAN: ${metric}.`,
          ].join("\n"),
          metric,
        },
      ];

    case "STORE_AUDIT":
      return [
        {
          type: "STORE_AUDIT",
          title: clip(`Audit etalase — ${product.name}`, 200),
          summary: clip(
            `Audit judul, kata kunci, deskripsi, foto, dan variasi ${product.name}.`,
            2_000,
          ),
          body: [
            `AUDIT ETALASE — ${product.name} (${price})`,
            "1. Judul produk: letakkan merek + kategori + varian utama di 60 karakter pertama.",
            `2. Kata kunci: turunkan dari deskripsi — ${detail}`,
            "3. Deskripsi SKU: jawab tiga keberatan pembeli (bahan, ukuran, cara pakai).",
            "4. Foto: minimal 5 — produk utuh, detail tekstur, ukuran di tangan, kemasan, dan cara pakai.",
            "5. Variasi: pastikan setiap varian punya foto dan stok yang akurat.",
            "",
            `AUDIENS: ${audience}.`,
            `METRIK: ${metric}.`,
          ].join("\n"),
          metric,
        },
      ];

    case "PROMO_PLAN":
      return [
        {
          type: "PROMO_PLAN",
          title: clip(`Mekanik promo — ${title}`, 200),
          summary: clip(
            `Mekanik promo ${product.name} dengan pagar margin.`,
            2_000,
          ),
          body: [
            `MEKANIK: ${title}`,
            `PRODUK: ${product.name} (${price}).`,
            "",
            "PAGAR MARGIN",
            "- Diskon maksimum 15% dari harga etalase; jangan menumpuk voucher platform.",
            "- Bundling hanya dengan item yang stoknya sehat.",
            "- Hentikan mekanik bila margin per pesanan turun di bawah batas CEO.",
            "",
            "PERIODE: 3 hari, evaluasi harian.",
            `TARGET: ${metric}.`,
          ].join("\n"),
          metric,
        },
      ];

    case "AD_STRUCTURE":
      return [
        {
          type: "AD_STRUCTURE",
          title: clip(`Struktur iklan — ${title}`, 200),
          summary: clip(
            `Struktur kampanye berbayar untuk ${product.name}.`,
            2_000,
          ),
          body: [
            `STRUKTUR: ${title}`,
            "1. Prospecting (50% budget): audiens dingin, kreatif UGC 15 detik.",
            "2. Retargeting (30% budget): pengunjung produk dan keranjang terbengkalai.",
            "3. Loyalitas (20% budget): pembeli lama, penawaran repeat order.",
            "",
            `KREATIF: ${product.name} — ${detail}`,
            `TARGET: ${metric}; angka final ditetapkan CEO sebelum kampanye jalan.`,
            "KILL SWITCH: hentikan adset bila biaya per akuisisi melewati 1,5× rata-rata selama 3 hari.",
          ].join("\n"),
          metric,
        },
      ];
  }
}
