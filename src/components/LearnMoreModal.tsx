import { ExternalLink, Info, Lock, Mail, MessageCircle, MonitorSmartphone, Tv, X } from 'lucide-react';
import React from 'react';

interface LearnMoreModalProps {
  onClose: () => void;
  fullPage?: boolean;
}

export const CONTACT_EMAIL = 'dyssportoficial@gmail.com';
export const SUPPORT_WHATSAPP_URL = 'https://wa.me/5584996280261';
export const SUPPORT_WHATSAPP_LABEL = '(84) 99628-0261';

export const LearnMoreContent: React.FC = () => (
  <div className="space-y-6 text-sm text-slate-300 leading-relaxed">
    <div className="rounded-xl bg-[#060D1A] border border-[#183159] p-4 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-3">
      <div>
        <span className="font-semibold text-white">LINKCERTO TV HD</span> ·{' '}
        <span className="text-[#F97316] font-semibold">Porque é Muito + do que Internet</span>
      </div>
      <a
        href={`mailto:${CONTACT_EMAIL}`}
        className="font-mono-tabular text-slate-200 hover:text-[#F97316] underline"
      >
        {CONTACT_EMAIL}
      </a>
    </div>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
        <Tv className="h-4 w-4 text-[#F97316] shrink-0" />
        <span>Sobre o LINKCERTO TV HD</span>
      </h3>
      <p>
        O <strong>LINKCERTO TV HD</strong> é uma plataforma completa de streaming com canais ao vivo, catálogo de filmes e séries sob demanda organizados por categorias, histórico de reprodução (&ldquo;Continue assistindo&rdquo;) e favoritos sincronizados na sua conta.
      </p>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
        <MonitorSmartphone className="h-4 w-4 text-[#F97316] shrink-0" />
        <span>Dispositivos Compatíveis</span>
      </h3>
      <ul className="list-disc pl-5 space-y-1.5">
        <li><strong>Roku TV / Roku OS:</strong> canal dedicado com navegação por controle remoto e reprodução nativa HLS.</li>
        <li><strong>Android TV &amp; TV Box:</strong> interface adaptada para telas grandes e suporte a controle D-Pad.</li>
        <li><strong>Celulares &amp; Navegadores Web:</strong> acesso direto pelo navegador com qualidade adaptativa M3U8/HLS.</li>
      </ul>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
        <Lock className="h-4 w-4 text-[#F97316] shrink-0" />
        <span>Segurança, Telas e Controle Parental</span>
      </h3>
      <p>
        Cada assinatura conta com login exclusivo criado pelo administrador, controle de limite simultâneo de telas (gerenciável na aba <strong>Minha Conta</strong>) e bloqueio opcional por senha em canais adultos (+18).
      </p>
    </section>

    <section className="space-y-3 rounded-xl bg-[#060D1A] border border-[#183159] p-4">
      <h3 className="font-display text-base font-bold text-white">Contato Oficial e Suporte</h3>
      <p className="text-xs text-slate-300">
        Precisa contratar um acesso, renovar sua assinatura ou tirar dúvidas técnicas? Fale diretamente conosco:
      </p>
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <a
          href={`mailto:${CONTACT_EMAIL}`}
          className="inline-flex items-center gap-2 rounded-lg bg-[#13294B] border border-[#23457A] px-4 py-2 text-xs font-semibold text-white hover:border-[#F97316] transition-colors"
        >
          <Mail className="h-3.5 w-3.5 text-[#F97316]" />
          <span>{CONTACT_EMAIL}</span>
        </a>
        <a
          href={SUPPORT_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-semibold text-white hover:bg-[#EA580C] transition-colors"
        >
          <MessageCircle className="h-3.5 w-3.5" />
          <span>WhatsApp {SUPPORT_WHATSAPP_LABEL}</span>
        </a>
      </div>
    </section>
  </div>
);

export const LearnMoreModal: React.FC<LearnMoreModalProps> = ({
  onClose,
  fullPage = false,
}) => {
  if (fullPage) {
    return (
      <div className="min-h-screen bg-[#060D1A] text-slate-100 flex flex-col">
        <header className="flex items-center justify-between gap-4 px-6 py-5 border-b border-[#112340] bg-[#040914]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#112A4F] border border-[#1E447A] text-[#F97316]">
              <Info className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-white">Saiba Mais</h1>
              <p className="text-xs text-slate-400">LINKCERTO TV HD</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#0D1E3A] border border-[#1E3B68] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-[#F97316] transition-colors"
          >
            Voltar ao Aplicativo
          </button>
        </header>
        <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-8">
          <div className="rounded-2xl bg-[#0A162B] border border-[#183159] p-6 sm:p-8 shadow-2xl">
            <LearnMoreContent />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="learn-more-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[#0A162B] border border-[#1E3B68] shadow-2xl">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#183159] bg-[#071122]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#132C54] border border-[#224A87] text-[#F97316] shrink-0">
              <Info className="h-4 w-4" />
            </div>
            <div>
              <h2 id="learn-more-modal-title" className="font-display text-base font-bold text-white">
                Saiba Mais — LINKCERTO TV HD
              </h2>
              <p className="text-[11px] text-slate-400">Informações da Plataforma e Contato</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Saiba Mais"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[#13294B] hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          <LearnMoreContent />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-[#183159] bg-[#071122]">
          <a
            href="/saiba-mais.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-[#F97316] transition-colors"
          >
            <span>Abrir página pública</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#F97316] px-5 py-2 text-xs font-semibold text-white hover:bg-[#EA580C] transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
