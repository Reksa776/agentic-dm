"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiClientError, errorMessage, fetchJson } from "@/lib/api-client";
import { formatIdr } from "@/lib/format";
import {
  normalizeClientDetail,
  type ClientDetail,
} from "@/lib/types";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { Icon } from "@/components/workspace/icons";

type ProductDraft = {
  name: string;
  price: string;
  keyBenefit: string;
  isHero: boolean;
};

type FormState = {
  toneOfVoice: string;
  targetAudience: string;
  primaryColor: string;
  secondaryColor: string;
  fontFamily: string;
  bannedWords: string[];
  products: ProductDraft[];
};

const HEX = /^#[0-9a-fA-F]{6}$/;

function formFromClient(client: ClientDetail): FormState {
  return {
    toneOfVoice: client.toneOfVoice,
    targetAudience: client.targetAudience,
    primaryColor: client.primaryColor,
    secondaryColor: client.secondaryColor,
    fontFamily: client.fontFamily,
    bannedWords: [...client.bannedWords],
    products: client.products.map((product) => ({
      name: product.name,
      price: product.priceIdr === undefined ? "" : String(product.priceIdr),
      keyBenefit: product.description,
      isHero: product.isHero,
    })),
  };
}

function readableTextColor(hex: string): string {
  if (!HEX.test(hex)) return "#ffffff";
  const value = hex.replace("#", "");
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#0b0e0c" : "#ffffff";
}

function fontStack(fontFamily: string): string {
  return `"${fontFamily}", ui-sans-serif, system-ui, sans-serif`;
}

function validate(form: FormState): Record<string, string> {
  const errors: Record<string, string> = {};

  if (form.toneOfVoice.trim().length < 10) {
    errors.toneOfVoice = "Tone of voice minimal 10 karakter.";
  }
  if (form.targetAudience.trim().length < 10) {
    errors.targetAudience = "Target audience minimal 10 karakter.";
  }
  if (!HEX.test(form.primaryColor)) {
    errors.primaryColor = "Gunakan format hex #RRGGBB.";
  }
  if (!HEX.test(form.secondaryColor)) {
    errors.secondaryColor = "Gunakan format hex #RRGGBB.";
  }
  if (!form.fontFamily.trim()) {
    errors.fontFamily = "Font family wajib diisi.";
  }
  if (form.bannedWords.length > 100) {
    errors.bannedWords = "Maksimal 100 banned words.";
  }
  if (form.bannedWords.some((word) => word.length > 120)) {
    errors.bannedWords = "Setiap banned word maksimal 120 karakter.";
  }

  const seenNames = new Set<string>();
  for (const product of form.products) {
    if (!product.name.trim()) {
      errors.products = "Setiap produk wajib punya nama.";
      break;
    }
    const key = product.name.trim().toLowerCase();
    if (seenNames.has(key)) {
      errors.products = "Nama produk tidak boleh duplikat.";
      break;
    }
    seenNames.add(key);

    if (product.price !== "" && !/^\d+$/.test(product.price)) {
      errors.products = "Harga harus angka bulat (tanpa titik/koma).";
      break;
    }
    if (product.keyBenefit.length > 2_000) {
      errors.products = "Key benefit maksimal 2.000 karakter.";
      break;
    }
  }

  return errors;
}

export function BrandDnaVault() {
  const { activeClient, loading: clientsLoading, refreshClients } =
    useWorkspace();
  const activeClientId = activeClient?.id ?? null;

  const [client, setClient] = useState<ClientDetail | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [baseline, setBaseline] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [validation, setValidation] = useState<Record<string, string>>({});
  const [serverDetails, setServerDetails] = useState<
    { path: string; message: string }[]
  >([]);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [wordInput, setWordInput] = useState("");

  const loadClient = useCallback(async () => {
    if (!activeClientId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);

    try {
      const data = await fetchJson<{ client: unknown }>(
        `/api/clients/${encodeURIComponent(activeClientId)}`,
      );
      const normalized = normalizeClientDetail(data.client);
      if (!normalized) throw new Error("Format data client tidak dikenali");

      setClient(normalized);
      setForm(formFromClient(normalized));
      setBaseline(formFromClient(normalized));
      setValidation({});
      setServerDetails([]);
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [activeClientId]);

  useEffect(() => {
    setClient(null);
    setForm(null);
    setBaseline(null);
    setToast(null);
    void loadClient();
  }, [loadClient]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6_000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const isDirty = useMemo(() => {
    if (!form || !baseline) return false;
    return JSON.stringify(form) !== JSON.stringify(baseline);
  }, [baseline, form]);

  const updateForm = <K extends keyof FormState>(
    key: K,
    value: FormState[K],
  ) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setValidation((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const updateProduct = (
    index: number,
    patch: Partial<ProductDraft>,
  ) => {
    setForm((current) => {
      if (!current) return current;
      return {
        ...current,
        products: current.products.map((product, productIndex) =>
          productIndex === index ? { ...product, ...patch } : product,
        ),
      };
    });
    setValidation((current) => {
      if (!current.products) return current;
      const next = { ...current };
      delete next.products;
      return next;
    });
  };

  const addBannedWord = () => {
    const candidate = wordInput.trim();
    if (!candidate || !form) return;

    if (candidate.length > 120) {
      setValidation((current) => ({
        ...current,
        bannedWords: "Maksimal 120 karakter per banned word.",
      }));
      return;
    }

    if (
      form.bannedWords.some(
        (word) => word.toLowerCase() === candidate.toLowerCase(),
      )
    ) {
      setValidation((current) => ({
        ...current,
        bannedWords: "Frasa ini sudah ada di daftar.",
      }));
      return;
    }

    if (form.bannedWords.length >= 100) {
      setValidation((current) => ({
        ...current,
        bannedWords: "Maksimal 100 banned words.",
      }));
      return;
    }

    updateForm("bannedWords", [...form.bannedWords, candidate]);
    setWordInput("");
  };

  const handleSave = async () => {
    if (!form || !client) return;

    const errors = validate(form);
    setValidation(errors);
    setServerDetails([]);

    if (Object.keys(errors).length > 0) {
      setToast({
        tone: "error",
        message: "Periksa kembali field yang ditandai sebelum menyimpan.",
      });
      return;
    }

    setSaving(true);

    try {
      const data = await fetchJson<{ client: unknown }>(
        `/api/clients/${encodeURIComponent(client.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            toneOfVoice: form.toneOfVoice.trim(),
            targetAudience: form.targetAudience.trim(),
            primaryColor: form.primaryColor,
            secondaryColor: form.secondaryColor,
            fontFamily: form.fontFamily.trim(),
            bannedWords: form.bannedWords,
            products: form.products.map((product) => ({
              name: product.name.trim(),
              description: product.keyBenefit.trim(),
              ...(product.price === ""
                ? {}
                : { priceIdr: Number(product.price) }),
              isHero: product.isHero,
            })),
          }),
        },
      );

      const updated = normalizeClientDetail(data.client);
      if (!updated) throw new Error("Respons simpan tidak dikenali");

      const nextForm = formFromClient(updated);
      setClient(updated);
      setForm(nextForm);
      setBaseline(nextForm);
      setToast({
        tone: "success",
        message: "Brand DNA tersimpan dan siap dipakai pipeline berikutnya.",
      });
      await refreshClients();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setServerDetails(error.details);
      }
      setToast({ tone: "error", message: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };

  if (clientsLoading || loading) {
    return (
      <div className="space-y-4 p-4 sm:p-6">
        <div className="h-20 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_330px]">
          <div className="h-[560px] animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
          <div className="h-[360px] animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.025]" />
        </div>
      </div>
    );
  }

  if (!activeClient) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-white/[0.08] bg-[#0d100e] p-8 text-center">
          <h1 className="text-lg font-semibold text-zinc-100">
            Belum ada client
          </h1>
          <p className="mt-2 text-xs text-zinc-500">
            Jalankan seed data untuk mengisi Brand DNA demo.
          </p>
        </div>
      </div>
    );
  }

  if (loadError || !client || !form) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-rose-400/15 bg-[#0d100e] p-8 text-center">
          <h1 className="text-lg font-semibold text-rose-200">
            Brand DNA gagal dimuat
          </h1>
          <p className="mt-2 text-xs text-zinc-500">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadClient()}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-1.5 text-[11px] text-zinc-200 transition hover:bg-white/[0.04]"
          >
            <Icon name="refresh" className="h-3 w-3" /> Coba lagi
          </button>
        </div>
      </div>
    );
  }

  const previewPrimary = HEX.test(form.primaryColor)
    ? form.primaryColor
    : "#111111";
  const previewSecondary = HEX.test(form.secondaryColor)
    ? form.secondaryColor
    : "#F5F5F5";

  return (
    <div className="min-w-0 px-4 pb-8 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3 py-5">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-lime-300/80">
            Brand DNA Vault
            <span className="h-px w-6 bg-lime-300/30" />
          </p>
          <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-zinc-50 sm:text-2xl">
            Memori merek yang dipakai setiap agen.
          </h1>
          <p className="mt-1 text-xs text-zinc-500">
            {client.name}
            <span className="mx-1.5 text-zinc-700">·</span>
            {client.industry}
            <span className="mx-1.5 text-zinc-700">·</span>
            <span className="font-mono text-[10px]">{client.id}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-white/[0.08] px-2.5 py-1 text-[10px] text-zinc-400">
            Tenant-scoped
          </span>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !isDirty}
            className="rounded-lg bg-lime-300 px-3.5 py-2 text-[11px] font-semibold text-[#0a0d0b] transition hover:bg-lime-200 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-zinc-500"
          >
            {saving ? "Menyimpan…" : "Simpan Brand DNA"}
          </button>
        </div>
      </header>

      {toast && (
        <div
          role="status"
          className={`mb-3 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed ${
            toast.tone === "success"
              ? "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200"
              : "border-rose-400/20 bg-rose-400/[0.06] text-rose-200"
          }`}
        >
          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
          <p className="flex-1">{toast.message}</p>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="opacity-60 transition hover:opacity-100"
          >
            <Icon name="close" className="h-3 w-3" />
          </button>
        </div>
      )}

      {serverDetails.length > 0 && (
        <div className="mb-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.05] px-3 py-2.5">
          <p className="text-[11px] font-medium text-rose-200">
            Server menolak perubahan:
          </p>
          <ul className="mt-1.5 space-y-1">
            {serverDetails.map((detail, index) => (
              <li key={`${detail.path}-${index}`} className="text-[10px] text-rose-200/80">
                <span className="font-mono text-rose-300/70">
                  {detail.path || "payload"}:
                </span>{" "}
                {detail.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0 space-y-4">
          <Section
            title="Identitas visual"
            description="Dipakai overlay tipografi dan komposit slide."
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <ColorField
                label="Primary color"
                value={form.primaryColor}
                error={validation.primaryColor}
                onChange={(value) => updateForm("primaryColor", value)}
              />
              <ColorField
                label="Secondary color"
                value={form.secondaryColor}
                error={validation.secondaryColor}
                onChange={(value) => updateForm("secondaryColor", value)}
              />
            </div>
            <label className="mt-3 block">
              <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Font family
              </span>
              <input
                value={form.fontFamily}
                onChange={(event) =>
                  updateForm("fontFamily", event.target.value)
                }
                maxLength={120}
                placeholder="Plus Jakarta Sans"
                className="w-full rounded-xl border border-white/[0.08] bg-[#090b0a] px-3 py-2 text-sm text-zinc-200 outline-none transition placeholder:text-zinc-600 focus:border-lime-300/40"
              />
              {validation.fontFamily && (
                <FieldError message={validation.fontFamily} />
              )}
              <span className="mt-1 block text-[9px] text-zinc-600">
                Preview memakai font ini jika tersedia di perangkat. Render PNG
                final menunggu Tahap 4.
              </span>
            </label>
          </Section>

          <Section
            title="Voice & audience"
            description="Konteks yang dimuat Orchestrator sebelum setiap generasi."
          >
            <label className="block">
              <span className="mb-1.5 flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Tone of voice
                <span className="font-mono tracking-normal text-zinc-600">
                  {form.toneOfVoice.length}/2000
                </span>
              </span>
              <textarea
                value={form.toneOfVoice}
                onChange={(event) =>
                  updateForm("toneOfVoice", event.target.value)
                }
                rows={5}
                maxLength={2_000}
                className="w-full resize-y rounded-xl border border-white/[0.08] bg-[#090b0a] px-3 py-2.5 text-xs leading-relaxed text-zinc-200 outline-none transition focus:border-lime-300/40"
              />
              {validation.toneOfVoice && (
                <FieldError message={validation.toneOfVoice} />
              )}
            </label>

            <label className="mt-3 block">
              <span className="mb-1.5 flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                Target audience
                <span className="font-mono tracking-normal text-zinc-600">
                  {form.targetAudience.length}/2000
                </span>
              </span>
              <textarea
                value={form.targetAudience}
                onChange={(event) =>
                  updateForm("targetAudience", event.target.value)
                }
                rows={4}
                maxLength={2_000}
                className="w-full resize-y rounded-xl border border-white/[0.08] bg-[#090b0a] px-3 py-2.5 text-xs leading-relaxed text-zinc-200 outline-none transition focus:border-lime-300/40"
              />
              {validation.targetAudience && (
                <FieldError message={validation.targetAudience} />
              )}
            </label>
          </Section>

          <Section
            title="Banned words"
            description="Critic menolak frasa ini secara deterministik, sebelum evaluasi LLM."
            action={
              <span className="font-mono text-[10px] text-zinc-600">
                {form.bannedWords.length}/100
              </span>
            }
          >
            <div className="flex flex-wrap gap-1.5">
              {form.bannedWords.length === 0 && (
                <p className="text-[11px] text-zinc-600">
                  Belum ada frasa terlarang.
                </p>
              )}
              {form.bannedWords.map((word) => (
                <span
                  key={word}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/20 bg-rose-400/[0.05] py-1 pl-2.5 pr-1 text-[10px] text-rose-200"
                >
                  {word}
                  <button
                    type="button"
                    aria-label={`Hapus ${word}`}
                    onClick={() =>
                      updateForm(
                        "bannedWords",
                        form.bannedWords.filter((item) => item !== word),
                      )
                    }
                    className="flex h-4 w-4 items-center justify-center rounded-full text-rose-300/60 transition hover:bg-rose-300/10 hover:text-rose-100"
                  >
                    <Icon name="close" className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>

            <div className="mt-3 flex gap-2">
              <input
                value={wordInput}
                onChange={(event) => {
                  setWordInput(event.target.value);
                  if (validation.bannedWords) {
                    setValidation((current) => {
                      const next = { ...current };
                      delete next.bannedWords;
                      return next;
                    });
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addBannedWord();
                  }
                }}
                maxLength={120}
                placeholder="Tambah frasa terlarang lalu Enter"
                className="min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-[#090b0a] px-3 py-2 text-xs text-zinc-200 outline-none transition placeholder:text-zinc-600 focus:border-lime-300/40"
              />
              <button
                type="button"
                onClick={addBannedWord}
                disabled={!wordInput.trim()}
                className="rounded-lg border border-white/[0.1] px-3 py-2 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:text-zinc-600"
              >
                Tambah
              </button>
            </div>
            {validation.bannedWords && (
              <FieldError message={validation.bannedWords} />
            )}
          </Section>

          <Section
            title="Products"
            description="Nama, harga, dan key benefit dipakai Copywriter untuk menyusun penawaran."
            action={
              <button
                type="button"
                onClick={() =>
                  setForm((current) =>
                    current
                      ? {
                          ...current,
                          products: [
                            ...current.products,
                            {
                              name: "",
                              price: "",
                              keyBenefit: "",
                              isHero: false,
                            },
                          ],
                        }
                      : current,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-2.5 py-1.5 text-[10px] font-medium text-zinc-300 transition hover:bg-white/[0.04]"
              >
                <span className="text-sm leading-none">+</span> Produk
              </button>
            }
          >
            <div className="space-y-3">
              {form.products.length === 0 && (
                <p className="rounded-xl border border-dashed border-white/[0.08] px-3 py-5 text-center text-[11px] text-zinc-600">
                  Belum ada produk. Tambahkan minimal satu agar Copywriter punya
                  materi konkret.
                </p>
              )}

              {form.products.map((product, index) => (
                <div
                  key={index}
                  className="rounded-xl border border-white/[0.06] bg-white/[0.015] p-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-600">
                      Produk {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="flex items-center gap-3">
                      <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-zinc-400">
                        <input
                          type="checkbox"
                          checked={product.isHero}
                          onChange={(event) =>
                            updateProduct(index, {
                              isHero: event.target.checked,
                            })
                          }
                          className="h-3 w-3 accent-lime-300"
                        />
                        Hero
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((current) =>
                            current
                              ? {
                                  ...current,
                                  products: current.products.filter(
                                    (_, productIndex) =>
                                      productIndex !== index,
                                  ),
                                }
                              : current,
                          )
                        }
                        aria-label={`Hapus produk ${index + 1}`}
                        className="text-zinc-600 transition hover:text-rose-300"
                      >
                        <Icon name="close" className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_140px]">
                    <input
                      value={product.name}
                      onChange={(event) =>
                        updateProduct(index, { name: event.target.value })
                      }
                      maxLength={160}
                      placeholder="Nama produk"
                      className="w-full rounded-lg border border-white/[0.08] bg-[#090b0a] px-2.5 py-2 text-xs text-zinc-200 outline-none transition placeholder:text-zinc-600 focus:border-lime-300/40"
                    />
                    <div className="relative">
                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-[10px] text-zinc-600">
                        Rp
                      </span>
                      <input
                        value={product.price}
                        onChange={(event) =>
                          updateProduct(index, {
                            price: event.target.value.replace(/[^\d]/g, ""),
                          })
                        }
                        inputMode="numeric"
                        placeholder="0"
                        className="w-full rounded-lg border border-white/[0.08] bg-[#090b0a] py-2 pl-8 pr-2.5 text-xs text-zinc-200 outline-none transition placeholder:text-zinc-600 focus:border-lime-300/40"
                      />
                    </div>
                  </div>

                  <textarea
                    value={product.keyBenefit}
                    onChange={(event) =>
                      updateProduct(index, {
                        keyBenefit: event.target.value,
                      })
                    }
                    rows={2}
                    maxLength={2_000}
                    placeholder="Key benefit / deskripsi singkat"
                    className="mt-2 w-full resize-none rounded-lg border border-white/[0.08] bg-[#090b0a] px-2.5 py-2 text-xs leading-relaxed text-zinc-200 outline-none transition placeholder:text-zinc-600 focus:border-lime-300/40"
                  />
                </div>
              ))}
            </div>
            {validation.products && <FieldError message={validation.products} />}
          </Section>

          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.09] bg-[#0b0e0c] px-3 py-2.5">
            <p className="text-[10px] text-zinc-500">
              {isDirty
                ? "Ada perubahan yang belum disimpan."
                : "Brand DNA tersinkron dengan database."}
            </p>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || !isDirty}
              className="ml-auto rounded-lg bg-lime-300 px-4 py-2 text-[11px] font-semibold text-[#0a0d0b] transition hover:bg-lime-200 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-zinc-500"
            >
              {saving ? "Menyimpan…" : "Simpan perubahan"}
            </button>
          </div>
        </div>

        <aside className="space-y-3 xl:sticky xl:top-4 xl:self-start">
          <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0d100e]">
            <div
              className="p-5"
              style={{
                backgroundColor: previewPrimary,
                color: readableTextColor(previewPrimary),
                fontFamily: fontStack(form.fontFamily || "Inter"),
              }}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-sm font-bold"
                  style={{
                    backgroundColor: previewSecondary,
                    color: readableTextColor(previewSecondary),
                  }}
                >
                  {client.name.slice(0, 1)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{client.name}</p>
                  <p className="truncate text-[10px] opacity-70">
                    {client.industry}
                  </p>
                </div>
              </div>
              <p className="mt-5 text-[11px] leading-relaxed opacity-85">
                {form.toneOfVoice.slice(0, 150)}
                {form.toneOfVoice.length > 150 ? "…" : ""}
              </p>
              <div
                className="mt-4 h-[3px] w-10 rounded-full"
                style={{ backgroundColor: previewSecondary }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 p-3">
              <div className="rounded-lg border border-white/[0.06] p-2">
                <span
                  className="block h-5 w-full rounded"
                  style={{ backgroundColor: previewPrimary }}
                />
                <p className="mt-1.5 font-mono text-[9px] text-zinc-500">
                  {form.primaryColor}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] p-2">
                <span
                  className="block h-5 w-full rounded border border-white/[0.06]"
                  style={{ backgroundColor: previewSecondary }}
                />
                <p className="mt-1.5 font-mono text-[9px] text-zinc-500">
                  {form.secondaryColor}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#0d100e] p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              Snapshot
            </p>
            <dl className="mt-2.5 space-y-2 text-[11px]">
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Produk</dt>
                <dd className="font-mono text-zinc-300">
                  {form.products.length}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Hero products</dt>
                <dd className="font-mono text-zinc-300">
                  {form.products.filter((product) => product.isHero).length}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Banned words</dt>
                <dd className="font-mono text-zinc-300">
                  {form.bannedWords.length}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Timezone</dt>
                <dd className="font-mono text-zinc-300">{client.timezone}</dd>
              </div>
            </dl>

            <div className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-3">
              {form.products.slice(0, 4).map((product, index) => (
                <div
                  key={`${product.name}-${index}`}
                  className="flex items-baseline justify-between gap-2 text-[10px]"
                >
                  <span className="min-w-0 truncate text-zinc-400">
                    {product.name || "Produk tanpa nama"}
                  </span>
                  <span className="shrink-0 font-mono text-zinc-600">
                    {product.price === ""
                      ? "—"
                      : formatIdr(Number(product.price))}
                  </span>
                </div>
              ))}
              {form.products.length === 0 && (
                <p className="text-[10px] text-zinc-600">Belum ada produk.</p>
              )}
            </div>
          </div>

          <p className="px-1 text-[9px] leading-relaxed text-zinc-600">
            Perubahan di sini langsung dipakai pipeline berikutnya. Campaign
            yang sudah berjalan tidak diubah retroaktif.
          </p>
        </aside>
      </div>
    </div>
  );
}

function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-white/[0.07] bg-[#0d100e] p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-zinc-100">{title}</h2>
          <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-500">
            {description}
          </p>
        </div>
        {action}
      </div>
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

function ColorField({
  label,
  value,
  error,
  onChange,
}: {
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
        {label}
      </span>
      <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#090b0a] p-1.5">
        <input
          type="color"
          value={HEX.test(value) ? value : "#111111"}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          aria-label={`${label} picker`}
          className="h-8 w-9 cursor-pointer rounded-lg border-0 bg-transparent p-0"
        />
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={7}
          placeholder="#111111"
          className="min-w-0 flex-1 bg-transparent font-mono text-xs text-zinc-200 outline-none placeholder:text-zinc-600"
        />
      </div>
      {error && <FieldError message={error} />}
    </label>
  );
}

function FieldError({ message }: { message: string }) {
  return (
    <p className="mt-1 text-[10px] text-rose-300">{message}</p>
  );
}
