"use client";

import { useState } from "react";

export function CopierLien({ url, groupName }: { url: string; groupName: string }) {
  const [copied, setCopied] = useState(false);

  async function partager() {
    const text = `Rejoins mon groupe « ${groupName} » sur Brouzouf pour parier sur les matchs :`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Brouzouf", text, url });
        return;
      } catch {
        // Partage annulé : on copie à la place.
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-col gap-2">
      <code className="break-all rounded-lg bg-stone-100 p-2 text-xs">{url}</code>
      <button onClick={partager} className="rounded-xl bg-green-700 px-4 py-3 font-semibold text-white">
        {copied ? "Lien copié !" : "Inviter des amis"}
      </button>
    </div>
  );
}
