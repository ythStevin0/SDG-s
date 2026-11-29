import React, { useEffect } from 'react';
import { DecisionResult, formatKg, formatRp, PanjarResult } from './api';
import { JATENG_COORDS, WarehouseItem } from './offlineData';

export function formatSetaraKarung(qtyKg: number): string {
  const safeKg = Math.max(0, Math.round(qtyKg || 0));
  const ton = (safeKg / 1000).toLocaleString('id-ID', { maximumFractionDigits: 2 });
  const karung = Math.max(1, Math.round(safeKg / 100));
  return `${ton} ton (sekitar ${karung.toLocaleString('id-ID')} karung @100 kg)`;
}

export function formatTerbacaRupiah(rp: number): string {
  const abs = Math.abs(Math.round(rp || 0));
  if (abs >= 1_000_000_000) {
    return `sekitar Rp${(abs / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} miliar`;
  }
  if (abs >= 1_000_000) {
    return `sekitar Rp${(abs / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} juta`;
  }
  if (abs >= 1_000) {
    return `Rp${abs.toLocaleString('id-ID')}`;
  }
  return `Rp${abs}`;
}

export function BarnScaleLogo({
  lightOnDark = true,
  compact = false,
}: {
  lightOnDark?: boolean;
  compact?: boolean;
}) {
  const fg = lightOnDark ? '#FFFFFF' : 'var(--sj-ink)';
  const sub = lightOnDark ? 'var(--sj-gold-text)' : 'var(--sj-ink-muted)';
  const size = compact ? 32 : 36;

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M7 27 L32 8 L57 27"
          stroke={fg}
          strokeWidth="5.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line x1="13" y1="26" x2="13" y2="55" stroke={fg} strokeWidth="5.4" strokeLinecap="round" />
        <line x1="51" y1="26" x2="51" y2="55" stroke={fg} strokeWidth="5.4" strokeLinecap="round" />
        <line x1="9" y1="55" x2="55" y2="55" stroke={fg} strokeWidth="5.4" strokeLinecap="round" />
        <line x1="32" y1="17" x2="32" y2="34" stroke={fg} strokeWidth="4.2" strokeLinecap="round" />
        <line x1="20" y1="31" x2="44" y2="31" stroke={fg} strokeWidth="4.2" strokeLinecap="round" />
        <path
          d="M32 33 Q42 42 32 51 Q22 42 32 33 Z"
          fill="#E5AF42"
          stroke="#9A4206"
          strokeWidth="1.6"
        />
      </svg>
      <span className="flex flex-col leading-none">
        <span
          style={{ color: fg }}
          className={`font-black tracking-tight ${compact ? 'text-[13.5px]' : 'text-[15.5px]'}`}
        >
          Simpan
        </span>
        <span
          style={{ color: sub }}
          className={`font-extrabold tracking-tight mt-0.5 ${compact ? 'text-[13.5px]' : 'text-[15.5px]'}`}
        >
          Jual
        </span>
      </span>
    </span>
  );
}

export function SvgGlyph({
  name,
  className = 'w-5 h-5',
}: {
  name:
    | 'arrow-right'
    | 'arrow-down'
    | 'chevron-down'
    | 'menu'
    | 'close'
    | 'sun'
    | 'moon'
    | 'speaker'
    | 'text-size'
    | 'refresh'
    | 'grain'
    | 'barn'
    | 'handshake'
    | 'collapse'
    | 'check'
    | 'warn'
    | 'plus'
    | 'minus';
  className?: string;
}) {
  switch (name) {
    case 'arrow-right':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden="true" className={className}>
          <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'arrow-down':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true" className={className}>
          <path d="M12 4v16M6 14l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'chevron-down':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden="true" className={className}>
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'menu':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true" className={className}>
          <path d="M4 7h16M4 12h16M4 17h11" strokeLinecap="round" />
        </svg>
      );
    case 'close':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden="true" className={className}>
          <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
        </svg>
      );
    case 'sun':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={className}>
          <circle cx="12" cy="12" r="4.2" />
          <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8" strokeLinecap="round" />
        </svg>
      );
    case 'moon':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={className}>
          <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'speaker':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={className}>
          <path d="M11 5L6 9H3v6h3l5 4V5Z" strokeLinejoin="round" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" strokeLinecap="round" />
        </svg>
      );
    case 'text-size':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true" className={className}>
          <path d="M3 7V5h12v2M9 5v14M6.5 19h5M16 12h5M18.5 9.5v5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'refresh':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true" className={className}>
          <path d="M20 11a8 8 0 1 0 2 5.3M20 4v7h-7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'grain':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={className}>
          <path d="M12 21V7M12 13c-3.5 0-6-2.5-6-6 3.5 0 6 2.5 6 6ZM12 16c3.5 0 6-2.5 6-6-3.5 0-6 2.5-6 6Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'barn':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={className}>
          <path d="M3 10l9-6 9 6M5 9.5V20h14V9.5M9 20v-6h6v6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'handshake':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={className}>
          <path d="M8 11l4 4 7-7M3 13l5 5 3-3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'collapse':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true" className={className}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9 4v16" />
        </svg>
      );
    case 'check':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true" className={className}>
          <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'warn':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true" className={className}>
          <path d="M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'plus':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true" className={className}>
          <path d="M12 5v14M5 12h14" strokeLinecap="round" />
        </svg>
      );
    case 'minus':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true" className={className}>
          <path d="M5 12h14" strokeLinecap="round" />
        </svg>
      );
  }
}

export function SplitGoldCtaButton({
  label,
  onClick,
  href,
}: {
  label: string;
  onClick?: () => void;
  href?: string;
}) {
  if (href) {
    return (
      <a href={href} onClick={onClick} className="sj-split-cta">
        <span>{label}</span>
        <span className="sj-split-cta-circle">
          <SvgGlyph name="arrow-right" className="w-4 h-4" />
        </span>
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className="sj-split-cta">
      <span>{label}</span>
      <span className="sj-split-cta-circle">
        <SvgGlyph name="arrow-right" className="w-4 h-4" />
      </span>
    </button>
  );
}

export function StampBadge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'ok' | 'warn' | 'danger' | 'neutral';
}) {
  const styles: Record<string, React.CSSProperties> = {
    ok: {
      backgroundColor: 'var(--sj-ok-bg)',
      color: 'var(--sj-ok-ink)',
      borderColor: 'var(--sj-ok-ink)',
    },
    warn: {
      backgroundColor: 'var(--sj-warn-bg)',
      color: 'var(--sj-warn-ink)',
      borderColor: 'var(--sj-warn-ink)',
    },
    danger: {
      backgroundColor: 'var(--sj-danger-bg)',
      color: 'var(--sj-danger-ink)',
      borderColor: 'var(--sj-danger-ink)',
    },
    neutral: {
      backgroundColor: 'var(--sj-surface-alt)',
      color: 'var(--sj-ink)',
      borderColor: 'var(--sj-border)',
    },
  };

  return (
    <span
      style={styles[tone]}
      className="sj-stamp inline-flex items-center gap-1.5 border-[1.5px] px-3 py-1 text-xs font-extrabold tracking-wide"
    >
      <SvgGlyph name={tone === 'ok' || tone === 'neutral' ? 'check' : 'warn'} className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

export function LedgerRow({
  label,
  value,
  emphasize = false,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  emphasize?: boolean;
  tone?: 'ok' | 'danger';
}) {
  const valColor =
    tone === 'ok'
      ? 'var(--sj-ok-ink)'
      : tone === 'danger'
        ? 'var(--sj-danger-ink)'
        : 'var(--sj-ink)';
  const keepTogether = typeof value === 'string' && !value.includes(' vs ') && value.length <= 24;

  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
      <span
        style={{ color: emphasize ? 'var(--sj-ink)' : 'var(--sj-ink-muted)' }}
        className={`min-w-0 ${emphasize ? 'text-[15px] font-extrabold' : 'text-sm font-semibold'}`}
      >
        {label}
      </span>
      <span
        style={{ color: valColor }}
        className={`tabular-nums ml-auto text-right ${keepTogether ? 'whitespace-nowrap ' : ''}${
          emphasize ? 'text-base font-black' : 'text-[14.5px] font-bold'
        }`}
      >
        {value}
      </span>
    </div>
  );
}

// Ringkasan keputusan bergaya Buku Kas Desa agar petani awam langsung paham hasil dalam 3 detik
export function DecisionVerdictPanel({
  decision,
  panjar,
  onSpeak,
  primaryActionLabel,
  onPrimaryAction,
  secondaryAction,
}: {
  decision: DecisionResult;
  panjar?: PanjarResult | null;
  onSpeak: (text: string) => void;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  secondaryAction?: React.ReactNode;
}) {
  const isHold = decision.recommendation === 'TAHAN';
  const isRisky = decision.recommendation === 'TAHAN_BERISIKO';

  const headline = isHold
    ? `SIMPAN DI GUDANG ${decision.bestHorizonWeeks} MINGGU`
    : isRisky
      ? `BOLEH SIMPAN ${decision.bestHorizonWeeks} MINGGU, PANTAU HARGA`
      : 'LEBIH AMAN JUAL SEKARANG';

  const badgeLabel = isHold
    ? 'DISARANKAN SIMPAN'
    : isRisky
      ? 'SIMPAN HATI-HATI'
      : 'DISARANKAN JUAL';

  const netGain = panjar ? panjar.selisihTerhadapTahanRp : decision.best.selisihRp;
  const gainCaption = panjar
    ? netGain >= 0
      ? `Uang hasil panen terselamatkan dibanding terima panjar tengkulak`
      : `Tawaran panjar saat ini lebih tinggi dari proyeksi simpan`
    : decision.best.selisihRp >= 0
      ? `Tambahan hasil bersih sesudah dipotong semua ongkos gudang`
      : `Kenaikan harga belum cukup menutup ongkos sewa dan susut`;

  const speechText = `${headline}. ${decision.summarySentence} Harga jual minimal supaya tidak rugi ongkos simpan adalah ${formatRp(
    decision.best.titikImpasPerKg
  )} per kilogram.`;

  return (
    <div className="space-y-4">
      <div className="sj-verdict-banner p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            style={{ color: 'var(--sj-gold-text)' }}
            className="text-xs font-extrabold uppercase tracking-wider"
          >
            Kesimpulan Hitungan Jujur
          </span>
          <StampBadge
            label={badgeLabel}
            tone={isHold ? 'ok' : isRisky ? 'warn' : 'danger'}
          />
        </div>

        <h3 className="text-xl sm:text-2xl font-black leading-tight text-white">
          {headline}
        </h3>

        <div className="rounded-xl bg-black/25 border border-white/15 p-3.5">
          <span className="block text-xs font-bold text-[#EAF4EC]">{gainCaption}:</span>
          <strong
            style={{ color: netGain >= 0 ? 'var(--sj-gold-text)' : '#FCA5A5' }}
            className="tabular-nums block mt-0.5 text-2xl sm:text-3xl font-black"
          >
            {formatRp(netGain, true)}
          </strong>
        </div>

        <p className="text-sm sm:text-[15px] leading-relaxed text-[#FFF8E7] font-medium">
          {decision.summarySentence}
        </p>

        <div className="pt-1 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onSpeak(speechText)}
            style={{ backgroundColor: 'var(--sj-gold)', color: '#193226' }}
            className="focus-dark inline-flex min-h-[48px] items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black hover:brightness-105"
          >
            <SvgGlyph name="speaker" className="w-5 h-5" />
            <span>Dengarkan Suara Hasil</span>
          </button>
          {secondaryAction}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="sj-card p-4 space-y-1.5">
          <span className="block text-xs font-extrabold uppercase tracking-wide" style={{ color: 'var(--sj-ink-muted)' }}>
            Pilihan A · {panjar ? 'Terima Panjar Tengkulak' : 'Jual Langsung Hari Ini'}
          </span>
          <strong className="tabular-nums block text-xl font-black">
            {formatRp(panjar ? panjar.pendapatanPanjarRp : decision.pendapatanJualSegera)}
          </strong>
          <p className="text-xs leading-relaxed font-semibold" style={{ color: 'var(--sj-ink-muted)' }}>
            {panjar
              ? panjar.diskonTerhadapPasarPct > 0
                ? `Setara ${formatRp(panjar.hargaPanjarPerKg)}/kg (${panjar.diskonTerhadapPasarPct}% lebih murah dari harga pasar wajar hari ini).`
                : `Setara ${formatRp(panjar.hargaPanjarPerKg)}/kg langsung diterima tunai.`
              : 'Langsung lunas hari ini tanpa menunggu harga naik dan tanpa sewa gudang.'}
          </p>
        </div>

        <div className="sj-straw-box p-4 space-y-1.5">
          <span className="block text-xs font-extrabold uppercase tracking-wide">
            Pilihan B · Simpan di Gudang ({decision.bestHorizonWeeks} Minggu)
          </span>
          <strong className="tabular-nums block text-xl font-black">
            {formatRp(decision.best.pendapatanTahan)}
          </strong>
          <p className="text-xs leading-relaxed font-bold">
            {decision.pinjamanAwal > 0
              ? `Hari ini tetap bisa bawa pulang uang talangan ${formatRp(decision.pinjamanAwal)} (70%), sisanya cair saat barang terjual.`
              : `Hasil bersih sesudah dikurangi sewa gudang, ongkos angkut, dan susut simpan.`}
          </p>
        </div>
      </div>

      <div className="sj-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="block text-xs font-bold" style={{ color: 'var(--sj-ink-muted)' }}>
              Batas Harga Aman (Titik Impas Simpan)
            </span>
            <strong className="tabular-nums text-lg font-black">
              Minimal {formatRp(decision.best.titikImpasPerKg)}/kg saat dijual nanti
            </strong>
          </div>
          {decision.perluPengeringan && (
            <StampBadge
              label={`JEMUR DULU KE BOBOT ${formatKg(decision.qtySiap)}`}
              tone="warn"
            />
          )}
        </div>

        <details className="mt-3 pt-3 border-t" style={{ borderColor: 'var(--sj-border-subtle)' }}>
          <summary className="flex items-center justify-between gap-2 text-sm font-extrabold py-1">
            <span>Lihat rincian potongan jemur, sewa gudang, &amp; ongkos angkut</span>
            <SvgGlyph name="chevron-down" className="w-4 h-4 shrink-0" />
          </summary>
          <div className="mt-2 divide-y" style={{ borderColor: 'var(--sj-border-subtle)' }}>
            <LedgerRow
              label="Uang jika jual langsung di pasar hari ini"
              value={formatRp(decision.pendapatanJualSegera)}
            />
            {decision.perluPengeringan && (
              <LedgerRow
                label="Berat kering siap masuk gudang"
                value={`${formatKg(decision.qtySiap)} (susut air ${formatKg(decision.susutPengeringanKg)})`}
              />
            )}
            {decision.best.biayaPengeringan !== undefined && (
              <LedgerRow label="Ongkos jemur / pengeringan" value={formatRp(decision.best.biayaPengeringan)} />
            )}
            {decision.best.biayaSewa !== undefined && (
              <LedgerRow
                label={`Sewa gudang (${decision.best.days} hari)`}
                value={formatRp(decision.best.biayaSewa)}
              />
            )}
            {decision.best.biayaAngkut !== undefined && (
              <LedgerRow
                label="Ongkos angkut & timbang gudang"
                value={formatRp(decision.best.biayaAngkut + (decision.best.biayaTetap ?? 0))}
              />
            )}
            {decision.best.bungaPinjaman !== undefined && decision.best.bungaPinjaman > 0 && (
              <LedgerRow label="Bunga dana talangan resi gudang" value={formatRp(decision.best.bungaPinjaman)} />
            )}
            <LedgerRow
              label="Total seluruh ongkos simpan"
              value={formatRp(decision.best.totalBiayaSimpan)}
              emphasize
            />
            <LedgerRow
              label="Selisih untung simpan dibanding jual hari ini"
              value={`${formatRp(decision.best.selisihRp, true)} (${decision.best.selisihPct}%)`}
              emphasize
              tone={decision.best.selisihRp >= 0 ? 'ok' : 'danger'}
            />
          </div>
        </details>
      </div>

      {primaryActionLabel && onPrimaryAction && (
        <div className="pt-1 flex justify-end">
          <SplitGoldCtaButton label={primaryActionLabel} onClick={onPrimaryAction} />
        </div>
      )}
    </div>
  );
}

export function StatePanel({
  kind,
  title,
  message,
  actionLabel,
  onAction,
}: {
  kind: 'loading' | 'empty' | 'error';
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const isError = kind === 'error';
  return (
    <div
      role={isError ? 'alert' : 'status'}
      style={{
        backgroundColor: isError ? 'var(--sj-danger-bg)' : 'var(--sj-surface)',
        borderColor: isError ? 'var(--sj-danger-ink)' : 'var(--sj-border)',
        color: isError ? 'var(--sj-danger-ink)' : 'var(--sj-ink)',
      }}
      className="sj-card p-5"
    >
      <div className="flex items-center gap-2.5">
        <SvgGlyph name={isError ? 'warn' : 'grain'} className="w-5 h-5 shrink-0" />
        <strong className="text-base font-extrabold">{title}</strong>
      </div>
      <p
        style={{ color: isError ? 'var(--sj-danger-ink)' : 'var(--sj-ink-muted)' }}
        className="mt-1.5 text-sm leading-relaxed font-medium"
      >
        {message}
      </p>
      {actionLabel && onAction && (
        <div className="mt-4">
          <button type="button" onClick={onAction} className="sj-btn-primary">
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}

export function ForecastBreakEvenChart({
  latestPrice,
  breakEvenPerKg,
  predictions,
  series = [],
  mapePct,
  lowConfidence,
  region,
}: {
  latestPrice: number;
  breakEvenPerKg: number;
  predictions: { horizonWeeks: number; pricePoint: number; priceLow: number; priceHigh: number }[];
  series?: { tanggal: string; hargaPerKg: number }[];
  selectedModel?: string;
  mapePct?: number;
  dataPointsCount?: number;
  lowConfidence?: boolean;
  region?: string;
}) {
  const histSlice = series.slice(-12);
  const histPts = histSlice
    .slice(0, -1)
    .filter((_, idx) => idx % 3 === 0)
    .map((pt, idx) => ({
      label: idx === 0 ? '3 bln lalu' : '',
      price: pt.hargaPerKg,
      low: pt.hargaPerKg,
      high: pt.hargaPerKg,
    }));
  const forecastPts = [
    { label: 'Hari ini', price: latestPrice, low: latestPrice, high: latestPrice },
    ...predictions.map((p) => ({
      label: `${p.horizonWeeks} mgg lagi`,
      price: p.pricePoint,
      low: p.priceLow,
      high: p.priceHigh,
    })),
  ];
  const pts = [...histPts, ...forecastPts];

  const allVals = pts.flatMap((p) => [p.low, p.high]).concat([breakEvenPerKg]);
  const minVal = Math.min(...allVals) * 0.94;
  const maxVal = Math.max(...allVals) * 1.07;
  const span = Math.max(200, maxVal - minVal);

  const w = 640;
  const h = 236;
  const padL = 70;
  const padR = 46;
  const padT = 30;
  const padB = 38;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const xAt = (idx: number) => padL + (idx / Math.max(1, pts.length - 1)) * plotW;
  const yAt = (val: number) => padT + plotH - ((val - minVal) / span) * plotH;

  const fcStart = histPts.length;
  const histLinePts = pts.slice(0, fcStart + 1).map((p, i) => `${xAt(i)},${yAt(p.price)}`).join(' ');
  const fcLinePts = pts
    .slice(fcStart)
    .map((p, i) => `${xAt(fcStart + i)},${yAt(p.price)}`)
    .join(' ');

  const upperBandPts = forecastPts.map((p, i) => `${xAt(fcStart + i)},${yAt(p.high)}`);
  const lowerBandPts = forecastPts
    .slice()
    .reverse()
    .map((p, revIdx) => `${xAt(fcStart + (forecastPts.length - 1 - revIdx))},${yAt(p.low)}`);
  const bandPolygon = [...upperBandPts, ...lowerBandPts].join(' ');
  const upperLinePts = upperBandPts.join(' ');
  const lowerLinePts = forecastPts.map((p, i) => `${xAt(fcStart + i)},${yAt(p.low)}`).join(' ');
  const yBreakEven = yAt(breakEvenPerKg);

  return (
    <div className="sj-card p-4 sm:p-5 mt-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <strong className="text-[15px] font-extrabold block" style={{ color: 'var(--sj-ink)' }}>
            Apakah perkiraan harga ke depan melewati batas aman {formatRp(breakEvenPerKg)}/kg?
          </strong>
          <p className="mt-1 text-xs leading-relaxed font-medium" style={{ color: 'var(--sj-ink-muted)' }}>
            Selama titik emas berada <strong>di atas garis putus oranye</strong>, menahan panen diprediksi menutup semua biaya simpan
            {region ? ` di wilayah ${region}` : ''}
            {mapePct !== undefined ? ` (rata-rata selisih riwayat ±${mapePct}%).` : '.'}
          </p>
        </div>
        {lowConfidence && <StampBadge label="DATA RIWAYAT TERBATAS" tone="warn" />}
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Grafik perkiraan harga 4 sampai 12 minggu ke depan dibanding batas aman titik impas ${formatRp(breakEvenPerKg)} per kilogram`}
        className="w-full h-auto"
      >
        <polygon points={bandPolygon} fill="rgba(229, 175, 66, 0.24)" />
        <polyline fill="none" stroke="#D97706" strokeWidth="1.4" strokeDasharray="3 3" points={upperLinePts} />
        <polyline fill="none" stroke="#D97706" strokeWidth="1.4" strokeDasharray="3 3" points={lowerLinePts} />

        <line
          x1={padL}
          y1={yBreakEven}
          x2={w - padR}
          y2={yBreakEven}
          stroke="#DC2626"
          strokeWidth="2.2"
          strokeDasharray="6 4"
        />
        <text x={padL - 8} y={yBreakEven + 4} textAnchor="end" fontSize="11.5" fontWeight="800" fill="#DC2626">
          Impas
        </text>

        {histPts.length > 0 && (
          <polyline
            fill="none"
            stroke="#5E8C71"
            strokeWidth="2.3"
            strokeDasharray="5 3"
            points={histLinePts}
          />
        )}

        <polyline
          fill="none"
          stroke="var(--sj-chart-line)"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={fcLinePts}
        />

        {forecastPts.map((p, idx) => {
          const i = fcStart + idx;
          return (
            <g key={p.label}>
              <circle cx={xAt(i)} cy={yAt(p.price)} r="5.5" fill="#E5AF42" stroke="#193226" strokeWidth="2" />
              <text
                x={xAt(i)}
                y={yAt(p.price) - 11}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="800"
                fill="currentColor"
              >
                {formatRp(p.price)}
              </text>
              <text
                x={xAt(i)}
                y={h - 8}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill="currentColor"
              >
                {p.label}
              </text>
            </g>
          );
        })}
        {histPts.length > 0 && (
          <text x={xAt(0)} y={h - 8} textAnchor="start" fontSize="10.5" fontWeight="700" fill="currentColor">
            Riwayat harga
          </text>
        )}
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs font-semibold" style={{ color: 'var(--sj-ink-muted)' }}>
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block w-4 border-t-2 border-dashed border-[#5E8C71]" />
            Harga Lalu
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block w-4 border-t-[3px]" style={{ borderColor: 'var(--sj-chart-line)' }} />
            Perkiraan Harga
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block w-3.5 h-3.5 rounded-sm bg-[#E5AF42]/40 border border-[#D97706]" />
            Rentang Kemungkinan
          </span>
          <span className="inline-flex items-center gap-1.5 font-bold" style={{ color: '#DC2626' }}>
            <span aria-hidden="true" className="inline-block w-4 border-t-2 border-dashed border-[#DC2626]" />
            Batas Aman Impas
          </span>
        </div>
        <span className="font-bold">Perkiraan riwayat pasar, bukan janji harga pasti.</span>
      </div>
    </div>
  );
}

export function WarehouseMapPanel({
  farmerKabupaten,
  warehouses,
  selectedId,
  onSelect,
}: {
  farmerKabupaten: string;
  warehouses: WarehouseItem[];
  selectedId?: string;
  onSelect: (wh: WarehouseItem) => void;
}) {
  const farmerCoord = JATENG_COORDS[farmerKabupaten] ?? JATENG_COORDS.Banyumas;
  const allLats = [farmerCoord[0], ...warehouses.map((w) => w.lat)];
  const allLngs = [farmerCoord[1], ...warehouses.map((w) => w.lng)];
  const minLat = Math.min(...allLats) - 0.14;
  const maxLat = Math.max(...allLats) + 0.14;
  const minLng = Math.min(...allLngs) - 0.18;
  const maxLng = Math.max(...allLngs) + 0.18;
  const latSpan = Math.max(0.25, maxLat - minLat);
  const lngSpan = Math.max(0.25, maxLng - minLng);

  const rawPos = (lat: number, lng: number) => ({
    leftPct: Math.min(82, Math.max(18, ((lng - minLng) / lngSpan) * 100)),
    topPct: Math.min(82, Math.max(18, (1 - (lat - minLat) / latSpan) * 100)),
  });

  const farmerPos = rawPos(farmerCoord[0], farmerCoord[1]);
  const placed: { leftPct: number; topPct: number }[] = [farmerPos];
  const whPositions = warehouses.map((w) => {
    const pos = rawPos(w.lat, w.lng);
    for (let attempt = 0; attempt < 6; attempt++) {
      const collides = placed.some(
        (p) => Math.abs(p.leftPct - pos.leftPct) < 22 && Math.abs(p.topPct - pos.topPct) < 18
      );
      if (!collides) break;
      pos.topPct = Math.min(84, Math.max(16, pos.topPct + (attempt % 2 === 0 ? 18 : -18 * (attempt + 1))));
      if (attempt >= 2) {
        pos.leftPct = Math.min(82, Math.max(18, pos.leftPct + (attempt % 2 === 0 ? 16 : -16)));
      }
    }
    placed.push({ ...pos });
    return pos;
  });
  const activeWh = warehouses.find((w) => w.id === selectedId) || warehouses[0];

  return (
    <section
      role="region"
      aria-label="Peta sebaran gudang Jawa Tengah"
      className="sj-card p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <strong className="text-base font-extrabold block">Peta Lokasi Gudang Terdekat</strong>
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--sj-ink-muted)' }}>
            Ketuk kotak gudang pada peta untuk melihat jarak dan sisa ruang kosongnya.
          </p>
        </div>
        {activeWh && (
          <a
            href={`https://www.openstreetmap.org/?mlat=${activeWh.lat}&mlon=${activeWh.lng}#map=13/${activeWh.lat}/${activeWh.lng}`}
            target="_blank"
            rel="noreferrer"
            className="sj-btn-outline text-xs px-3.5 py-2"
          >
            <span>Lihat Rute Peta Jalan</span>
            <SvgGlyph name="arrow-right" className="w-4 h-4" />
          </a>
        )}
      </div>

      <div
        style={{ backgroundColor: '#DDECD3', borderColor: 'var(--sj-border)' }}
        className="relative h-64 w-full rounded-xl border-[1.5px] overflow-hidden"
      >
        <div
          style={{
            left: `${farmerPos.leftPct}%`,
            top: `${farmerPos.topPct}%`,
            transform: 'translate(-50%, -50%)',
          }}
          className="absolute z-10 pointer-events-none"
        >
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-extrabold text-white border border-white">
            Posisi Anda ({farmerKabupaten})
          </span>
        </div>

        {warehouses.map((w, idx) => {
          const pos = whPositions[idx] || farmerPos;
          const isSelected = activeWh?.id === w.id;
          const pinBg = !w.score.isEligible ? '#57534E' : w.isSrg ? '#163A2A' : '#9A4206';
          return (
            <button
              key={w.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect(w)}
              style={{
                left: `${pos.leftPct}%`,
                top: `${pos.topPct}%`,
                transform: 'translate(-50%, -50%)',
                backgroundColor: pinBg,
                borderColor: isSelected ? '#E5AF42' : '#FFFFFF',
              }}
              className={`absolute z-20 inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold text-white ${
                isSelected ? 'z-30 ring-2 ring-[#193226]' : 'opacity-95 hover:opacity-100'
              }`}
            >
              <SvgGlyph name="barn" className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">
                {w.isSrg ? 'Gudang SRG' : 'Koperasi'} · Nilai {w.score.totalScore}
              </span>
            </button>
          );
        })}
      </div>

      {activeWh && (
        <div className="sj-straw-box px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
          <span className="font-extrabold">
            Dipilih: {activeWh.nama} ({activeWh.kabupaten}) · Sekitar {activeWh.score.distanceKm} km · Ruang kosong{' '}
            {formatKg(activeWh.tersediaKg)}
          </span>
          <StampBadge label={activeWh.isSrg ? 'RESMI SRG' : 'GUDANG MITRA'} tone="ok" />
        </div>
      )}
    </section>
  );
}

export function QuickAuthModal({
  open,
  onClose,
  onDemoSelect,
  onManualLogin,
  onRegister,
  busy,
  authError,
}: {
  open: boolean;
  onClose: () => void;
  onDemoSelect: (preset: string) => void;
  onManualLogin: (email: string, password: string) => void;
  onRegister: (payload: {
    nama: string;
    email: string;
    password: string;
    role: 'petani' | 'gudang' | 'pembeli';
    kabupaten: string;
  }) => void;
  busy: boolean;
  authError: string | null;
}) {
  const [formMode, setFormMode] = React.useState<'login' | 'register'>('login');
  const [nama, setNama] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [role, setRole] = React.useState<'petani' | 'gudang' | 'pembeli'>('petani');
  const [kabupaten, setKabupaten] = React.useState('Banyumas');
  const [localValidation, setLocalValidation] = React.useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const presets = [
    {
      id: 'petani',
      badge: 'Paling Sering Dipakai',
      title: 'Pak Slamet · Petani Padi & Jagung',
      sub: 'Lihat contoh stok panen 5 ton jagung & 4 ton gabah basah di Banyumas',
    },
    {
      id: 'poktan',
      badge: 'Patungan Gudang',
      title: 'Bu Rini · Ketua Kelompok Tani',
      sub: 'Gabungkan panen kecil anggota lewat kode TANIJAYA hingga 10 ton',
    },
    {
      id: 'gudang',
      badge: 'Penjaga Lumbung',
      title: 'Pak Joko · Pengelola Gudang SRG',
      sub: 'Terima titipan panen petani & kelola sisa kapasitas ruang simpan',
    },
    {
      id: 'pembeli',
      badge: 'Pembeli Pasti',
      title: 'Koperasi & Dapur SPPG Banyumas',
      sub: 'Pasang kuota Janji Beli dan beli langsung panen petani tanpa perantara',
    },
  ];

  const primaryPresets = presets.filter((p) => p.id === 'petani' || p.id === 'poktan');
  const otherPresets = presets.filter((p) => p.id !== 'petani' && p.id !== 'poktan');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      style={{ backgroundColor: 'rgba(14, 30, 22, 0.82)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="judul-dialog-akun"
        className="sj-card w-full max-w-xl max-h-[92dvh] overflow-y-auto p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="judul-dialog-akun" className="text-lg sm:text-xl font-black" style={{ color: 'var(--sj-ink)' }}>
              Pilih Akun Contoh (Langsung Masuk 1 Klik)
            </h2>
            <p className="text-sm mt-1" style={{ color: 'var(--sj-ink-muted)' }}>
              Tidak perlu mengetik email atau sandi untuk mencoba. Cukup ketuk salah satu peran di bawah:
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela pilihan akun"
            className="sj-btn-outline px-3.5 py-2 shrink-0"
          >
            <SvgGlyph name="close" className="w-4 h-4" />
            <span>Tutup</span>
          </button>
        </div>

        {(authError || localValidation) && (
          <div
            role="alert"
            style={{
              backgroundColor: 'var(--sj-danger-bg)',
              color: 'var(--sj-danger-ink)',
              borderColor: 'var(--sj-danger-ink)',
            }}
            className="mt-4 rounded-xl border-[1.5px] p-3.5 text-sm font-bold"
          >
            {localValidation || authError}
          </div>
        )}

        <div className="mt-4 space-y-2.5">
          {primaryPresets.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              disabled={busy}
              onClick={() => onDemoSelect(p.id)}
              style={
                idx === 0
                  ? { backgroundColor: 'var(--sj-straw-bg)', borderColor: 'var(--sj-straw-border)' }
                  : undefined
              }
              className="sj-btn-outline w-full justify-between text-left px-4 py-3.5"
            >
              <span className="min-w-0">
                <span className="inline-block rounded px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide mb-1" style={{ backgroundColor: 'var(--sj-surface-alt)', color: 'var(--sj-ink)' }}>
                  {p.badge}
                </span>
                <span className="block text-[15px] font-black" style={{ color: idx === 0 ? 'var(--sj-straw-ink)' : 'var(--sj-ink)' }}>
                  {p.title}
                </span>
                <span className="block text-xs sm:text-[13px] font-medium mt-0.5" style={{ color: idx === 0 ? 'var(--sj-straw-ink)' : 'var(--sj-ink-muted)' }}>
                  {p.sub}
                </span>
              </span>
              <SvgGlyph name="arrow-right" className="w-5 h-5 shrink-0" />
            </button>
          ))}

          <details className="sj-card-alt p-3">
            <summary className="flex items-center justify-between gap-2 py-1 text-xs sm:text-sm font-extrabold cursor-pointer">
              <span>Peran Lainnya (Pengelola Gudang &amp; Pembeli)</span>
              <SvgGlyph name="chevron-down" className="w-4 h-4 shrink-0" />
            </summary>
            <div className="mt-2.5 space-y-2">
              {otherPresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={busy}
                  onClick={() => onDemoSelect(p.id)}
                  className="sj-btn-outline w-full justify-between text-left px-4 py-3"
                >
                  <span className="min-w-0">
                    <span className="inline-block rounded px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide mb-1" style={{ backgroundColor: 'var(--sj-surface-alt)', color: 'var(--sj-ink)' }}>
                      {p.badge}
                    </span>
                    <span className="block text-[15px] font-black" style={{ color: 'var(--sj-ink)' }}>
                      {p.title}
                    </span>
                    <span className="block text-xs sm:text-[13px] font-medium mt-0.5" style={{ color: 'var(--sj-ink-muted)' }}>
                      {p.sub}
                    </span>
                  </span>
                  <SvgGlyph name="arrow-right" className="w-5 h-5 shrink-0" />
                </button>
              ))}
            </div>
          </details>
        </div>

        <details className="mt-5 pt-4 border-t" style={{ borderColor: 'var(--sj-border-subtle)' }}>
          <summary className="flex items-center justify-between gap-2 py-2 text-sm font-extrabold">
            <span>Sudah punya email sendiri atau ingin daftar akun baru? Ketuk di sini</span>
            <SvgGlyph name="chevron-down" className="w-4 h-4 shrink-0" />
          </summary>

          <div className="mt-3">
            <div className="grid grid-cols-2 gap-2 mb-4">
              <button
                type="button"
                aria-pressed={formMode === 'login'}
                onClick={() => {
                  setFormMode('login');
                  setLocalValidation(null);
                }}
                className={formMode === 'login' ? 'sj-btn-primary' : 'sj-btn-outline'}
              >
                Masuk Akun
              </button>
              <button
                type="button"
                aria-pressed={formMode === 'register'}
                onClick={() => {
                  setFormMode('register');
                  setLocalValidation(null);
                }}
                className={formMode === 'register' ? 'sj-btn-primary' : 'sj-btn-outline'}
              >
                Daftar Baru
              </button>
            </div>

            <form
              className="space-y-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!email.trim() || !email.includes('@')) {
                  setLocalValidation('Mohon isi alamat email yang benar (contoh: petani@demo.id).');
                  return;
                }
                if (formMode === 'register') {
                  if (nama.trim().length < 2) {
                    setLocalValidation('Mohon isi nama lengkap minimal 2 huruf.');
                    return;
                  }
                  if (password.length < 6) {
                    setLocalValidation('Kata sandi baru minimal 6 huruf atau angka.');
                    return;
                  }
                  setLocalValidation(null);
                  onRegister({ nama: nama.trim(), email: email.trim(), password, role, kabupaten });
                  return;
                }
                if (password.length < 4) {
                  setLocalValidation('Mohon isi kata sandi terlebih dahulu.');
                  return;
                }
                setLocalValidation(null);
                onManualLogin(email.trim(), password);
              }}
            >
              {formMode === 'register' && (
                <>
                  <div>
                    <label htmlFor="reg-nama" className="block text-sm font-extrabold mb-1">
                      Nama Bapak / Ibu / Kelompok Tani
                    </label>
                    <input
                      id="reg-nama"
                      type="text"
                      value={nama}
                      onChange={(e) => setNama(e.target.value)}
                      placeholder="Contoh: Pak Darto"
                      className="sj-input"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="reg-role" className="block text-sm font-extrabold mb-1">
                        Daftar Sebagai
                      </label>
                      <select
                        id="reg-role"
                        value={role}
                        onChange={(e) => setRole(e.target.value as 'petani' | 'gudang' | 'pembeli')}
                        className="sj-input"
                      >
                        <option value="petani">Petani / Pengurus Poktan</option>
                        <option value="gudang">Pengelola Gudang</option>
                        <option value="pembeli">Pembeli (Koperasi / SPPG)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="reg-kab" className="block text-sm font-extrabold mb-1">
                        Kabupaten / Kota
                      </label>
                      <select
                        id="reg-kab"
                        value={kabupaten}
                        onChange={(e) => setKabupaten(e.target.value)}
                        className="sj-input"
                      >
                        {Object.keys(JATENG_COORDS).map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label htmlFor="login-email" className="block text-sm font-extrabold mb-1">
                  Alamat Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Contoh: petani@demo.id"
                  className="sj-input"
                />
              </div>
              <div>
                <label htmlFor="login-password" className="block text-sm font-extrabold mb-1">
                  Kata Sandi
                </label>
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    formMode === 'register'
                      ? 'Minimal 6 huruf atau angka'
                      : 'Sandi akun contoh: demo12345'
                  }
                  className="sj-input"
                />
              </div>
              <button type="submit" disabled={busy} className="sj-btn-primary w-full">
                {busy
                  ? 'Sedang memproses...'
                  : formMode === 'register'
                    ? 'Buat Akun & Masuk'
                    : 'Masuk Sekarang'}
              </button>
            </form>
          </div>
        </details>
      </div>
    </div>
  );
}
