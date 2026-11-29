interface LoadingScreenProps {
  message: string;
}

export function LoadingScreen({ message }: LoadingScreenProps) {
  return (
    <div role="status" aria-live="polite" className="min-h-screen bg-[#020713] text-white flex items-center justify-center p-6">
      <div className="flex flex-col items-center gap-5 text-center">
        <img
          src="/assets/aistudio/logo_7f87d68b.png"
          alt="Punta Cana Academy"
          className="w-20 h-20 rounded-full border border-cyan-400/40 shadow-lg shadow-cyan-950/50"
        />
        <div aria-hidden="true" className="h-9 w-9 rounded-full border-4 border-cyan-900 border-t-cyan-400 motion-safe:animate-spin" />
        <p className="text-sm font-semibold text-slate-200">{message}</p>
      </div>
    </div>
  );
}
