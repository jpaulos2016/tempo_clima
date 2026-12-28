import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { FAILURE_CHECKLIST, PI_BLUEPRINT_FILES, type BlueprintFile } from '../data/piBlueprint';

type CategoryFilter = 'todos' | BlueprintFile['category'];

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'todos', label: 'Todos' },
  { id: 'arquitetura', label: 'Estrutura' },
  { id: 'banco-ia', label: 'SQLite e Gemini' },
  { id: 'python', label: 'Python' },
  { id: 'frontend', label: 'HTML leve' },
  { id: 'systemd', label: 'systemd' },
];

export function PiBlueprintView() {
  const [filter, setFilter] = useState<CategoryFilter>('todos');
  const [selectedPath, setSelectedPath] = useState<string>(PI_BLUEPRINT_FILES[0].path);
  const [copied, setCopied] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});

  const visibleFiles = filter === 'todos'
    ? PI_BLUEPRINT_FILES
    : PI_BLUEPRINT_FILES.filter((f) => f.category === filter);

  const activeFile =
    visibleFiles.find((f) => f.path === selectedPath) ||
    PI_BLUEPRINT_FILES.find((f) => f.path === selectedPath) ||
    visibleFiles[0];

  const handleSelectCategory = (cat: CategoryFilter) => {
    setFilter(cat);
    const list = cat === 'todos' ? PI_BLUEPRINT_FILES : PI_BLUEPRINT_FILES.filter((f) => f.category === cat);
    if (list.length > 0 && !list.some((f) => f.path === selectedPath)) {
      setSelectedPath(list[0].path);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadFile = (file: BlueprintFile) => {
    const filename = file.path.split('/').pop() || file.path;
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBundle = () => {
    const combined = PI_BLUEPRINT_FILES.map(
      (f) => `${'='.repeat(72)}\nFILE: ${f.path}\n${'='.repeat(72)}\n${f.content}\n`
    ).join('\n');
    const blob = new Blob([combined], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pedal-meteo-raspberry-pi-3bplus.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const completedCount = Object.values(checkedIds).filter(Boolean).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A]">
            Pacote de implantação — Raspberry Pi 3B+
          </h2>
          <p className="mt-1 text-sm text-[#475569]">
            Arquitetura modular completa em Python, SQLite, FastAPI, template HTML/JS leve e <span className="font-mono">systemd</span> para Raspberry Pi OS Lite 64-bit (1 GB RAM).
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadBundle}
          className="inline-flex items-center gap-2 rounded-lg border border-[#CBD3DC] bg-white px-4 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F5F7F9] whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Download className="h-3.5 w-3.5" />
          Baixar pacote completo (.txt)
        </button>
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#DFE4EA] bg-white p-1 w-fit">
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleSelectCategory(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              filter === tab.id ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* File explorer + code viewer */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4 rounded-xl border border-[#DFE4EA] bg-white p-2 max-h-[580px] overflow-y-auto">
          <div className="divide-y divide-[#EFF2F5]">
            {visibleFiles.map((file) => {
              const active = file.path === activeFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`block w-full rounded-lg px-3 py-2.5 text-left transition-colors ${
                    active ? 'bg-[#EFF6FF] text-[#0B5CAD]' : 'text-[#0F172A] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="font-mono text-xs font-medium truncate">{file.path}</div>
                  <div className="mt-0.5 text-[11px] text-[#64748B] line-clamp-1">{file.description}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-8 flex flex-col rounded-xl border border-[#DFE4EA] bg-[#0F172A] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E293B] px-4 py-3">
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold text-white truncate">{activeFile.path}</div>
              <div className="text-[11px] text-[#94A3B8] truncate">{activeFile.title}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#334155] px-2.5 py-1.5 text-xs font-medium text-[#E2E8F0] hover:bg-[#1E293B] whitespace-nowrap"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copiado' : 'Copiar'}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadFile(activeFile)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5CAD] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#094A8C] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Baixar
              </button>
            </div>
          </div>

          <pre className="code-scroll max-h-[520px] overflow-auto p-4 font-mono text-[12px] leading-relaxed text-[#E2E8F0]">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </div>

      {/* Interactive failure-mode & field test checklist */}
      <section className="rounded-xl border border-[#DFE4EA] bg-white">
        <div className="flex items-baseline justify-between gap-3 border-b border-[#E6EBF0] px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-[#0F172A]">
              Checklist de testes e limites de falha
            </h3>
            <p className="text-xs text-[#64748B]">
              Valide estes cenários na Raspberry Pi antes de depender do sistema para trilhas remotas.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-[#475569] whitespace-nowrap">
            {completedCount}/{FAILURE_CHECKLIST.length} verificados
          </span>
        </div>

        <ul className="divide-y divide-[#EFF2F5]">
          {FAILURE_CHECKLIST.map((item) => {
            const done = Boolean(checkedIds[item.id]);
            return (
              <li key={item.id} className="px-5 py-3.5">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={done}
                    onChange={(e) => setCheckedIds((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                    className="mt-1 h-4 w-4 rounded border-[#CBD3DC] accent-[#0B5CAD]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className={`text-sm font-medium ${done ? 'line-through text-[#64748B]' : 'text-[#0F172A]'}`}>
                      {item.scenario}
                    </div>
                    <p className="mt-0.5 text-xs text-[#475569]">{item.expectedBehavior}</p>
                    <p className="mt-1 font-mono text-[11px] text-[#64748B]">{item.testCommand}</p>
                  </div>
                </label>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
