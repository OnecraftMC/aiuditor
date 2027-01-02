import { useRef, useState } from "react";
import { reviewRevision } from "@/lib/revision-review";

type Props = { original: string; revision: string; onApply: () => void };

export function RevisionReview({ original, revision, onApply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const findings = reviewRevision(original, revision);
  const important = findings.filter(item => item.kind !== "Klaim");
  const active = selected === null ? undefined : findings[selected];

  function passage(source: string, index?: number, value?: string) {
    if (index === undefined || !value) return source;
    return <>
      {source.slice(0, index)}
      <mark className="bg-amber-soft underline font-semibold" data-change>{value}</mark>
      {source.slice(index + value.length)}
    </>;
  }

  function review(index: number) {
    setSelected(index);
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>("#revision-text [data-change]");
      target?.scrollIntoView({ block: "center" });
    });
  }

  return (
    <div className="space-y-4">
      <h3 className="font-semibold">Bandingkan naskah</h3>
      <details open={findings.length > 0}>
        <summary className="cursor-pointer text-sm">Angka dan sitasi ({important.length}) · Saran tinjauan klaim ({findings.length - important.length})</summary>
        <div className="max-h-48 overflow-auto">
          {findings.map((item, index) => (
            <button key={index} type="button" onClick={() => review(index)}
              className="block w-full text-left text-sm p-2 break-words hover:bg-emerald-soft" aria-pressed={selected === index}>
              {item.kind === "Klaim" ? "Tinjau klaim" : item.kind} · {item.from ?? "(ditambahkan)"} → {item.to ?? "(dihapus)"}
            </button>
          ))}
        </div>
      </details>
      <div id="revision-text" className="grid gap-3 lg:grid-cols-2">
        <div className="min-w-0 whitespace-pre-wrap break-words rounded-xl border border-border p-3 text-sm leading-relaxed"><h4 className="font-semibold mb-2">Asli</h4>{passage(original, active?.originalIndex, active?.from)}</div>
        <div className="min-w-0 whitespace-pre-wrap break-words rounded-xl bg-emerald-soft p-3 text-sm leading-relaxed"><h4 className="font-semibold mb-2">Revisi</h4>{passage(revision, active?.revisionIndex, active?.to)}</div>
      </div>
      <button type="button" className="rounded-lg bg-emerald px-4 py-2 text-white" onClick={() => important.length ? dialog.current?.showModal() : onApply()}>Terapkan semua revisi</button>
      <dialog ref={dialog} aria-labelledby="confirm-revision" className="m-auto w-full max-w-md rounded-xl p-5 backdrop:bg-black/40">
        <h3 id="confirm-revision" className="font-semibold">Terapkan revisi seluruh dokumen?</h3>
        <ul className="my-4 max-h-[50vh] overflow-auto text-sm">
          {important.map((item, index) => <li key={index} className="break-words py-1">{item.kind} · {item.from ?? "(ditambahkan)"} → {item.to ?? "(dihapus)"}</li>)}
        </ul>
        <button type="button" autoFocus className="p-2" onClick={() => dialog.current?.close()}>Kembali</button>
        <button type="button" className="rounded-lg bg-emerald text-white p-2" onClick={onApply}>Terapkan semua revisi</button>
      </dialog>
    </div>
  );
}
