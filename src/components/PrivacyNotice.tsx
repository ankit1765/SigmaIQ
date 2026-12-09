export function PrivacyNotice({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <p className="text-[11px] leading-snug text-[#808080]">
        Buyer activity used for reports is sent to OpenAI for generation. Demo
        data only; contact fields are redacted.
      </p>
    );
  }
  return (
    <div className="rounded-lg border border-[#d9e3e6] bg-white/90 px-3 py-2 text-[12px] leading-relaxed text-[#555]">
      <strong className="font-semibold text-[#333]">Data sharing:</strong> When
      you request a viewing, SigmaIQ sends that buyer’s logged activity
      (searches, views, saves, calculator use, and related signals) to OpenAI
      to produce the Buyer Intelligence Report. Contact details are redacted.
      This demo uses synthetic personas — treat real data as third-party
      processed if you enter it.
    </div>
  );
}
