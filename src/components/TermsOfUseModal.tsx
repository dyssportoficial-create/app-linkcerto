import { ExternalLink, Scale, ShieldAlert, Tv, X } from 'lucide-react';
import React from 'react';

interface TermsOfUseModalProps {
  onClose: () => void;
  fullPage?: boolean;
}

export const TERMS_LAST_UPDATED = '14 de dezembro de 2026';
export const SUPPORT_WHATSAPP_URL = 'https://wa.me/5584996280261';
export const SUPPORT_WHATSAPP_LABEL = '(84) 99628-0261';
export const SUPPORT_EMAIL = 'dyssportoficial@gmail.com';

export const TermsOfUseContent: React.FC = () => (
  <div className="space-y-6 text-sm text-slate-300 leading-relaxed">
    <div className="rounded-xl bg-[#060D1A] border border-[#183159] p-4 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-3">
      <div>
        <span className="font-semibold text-white">LINKCERTO TV HD</span> · Termos e Condições de Uso
      </div>
      <span className="font-mono-tabular text-slate-400">
        Atualizado em {TERMS_LAST_UPDATED}
      </span>
    </div>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
        <Scale className="h-4 w-4 text-[#F97316] shrink-0" />
        <span>1. Aceitação e Objeto</span>
      </h3>
      <p>
        Ao acessar ou utilizar o aplicativo <strong>LINKCERTO TV HD</strong> (em navegadores Web, Roku TV, Android TV, TV Box ou dispositivos móveis), o usuário declara ter lido, compreendido e concordado integralmente com estes Termos de Uso e com a nossa Política de Privacidade.
      </p>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white">2. Acesso, Credenciais e Limite de Telas</h3>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>
          <strong>Contas Gerenciadas:</strong> as credenciais de login e senha dos assinantes são criadas e controladas pelo administrador da plataforma, possuindo prazo de validade e limite específico de dispositivos simultâneos.
        </li>
        <li>
          <strong>Guarda das Credenciais:</strong> o assinante é responsável por manter seu usuário e senha em sigilo, não sendo permitido o compartilhamento indiscriminado com terceiros além do limite de telas contratado.
        </li>
        <li>
          <strong>Suspensão e Revogação:</strong> o acesso poderá ser bloqueado, encerrado ou ter sessões desconectadas em caso de expiração da assinatura, descumprimento destes Termos ou suspeita de uso indevido.
        </li>
      </ul>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
        <Tv className="h-4 w-4 text-[#F97316] shrink-0" />
        <span>3. Uso Permitido e Disponibilidade</span>
      </h3>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>O aplicativo destina-se exclusivamente ao uso pessoal, privado e não comercial do assinante autorizado.</li>
        <li>É expressamente proibido copiar, gravar, retransmitir publicamente, extrair URLs de transmissão ou comercializar o acesso aos canais, filmes e séries exibidos na plataforma.</li>
        <li>A estabilidade e a qualidade de vídeo dependem da velocidade da internet do usuário, das características do aparelho (Roku OS, Android ou navegador) e da disponibilidade dos fluxos cadastrados pelo administrador.</li>
      </ul>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 text-[#F97316] shrink-0" />
        <span>4. Controle Parental e Conteúdo Adulto (+18)</span>
      </h3>
      <p>
        Canais classificados como adultos (+18) podem contar com bloqueio por senha definida pelo administrador. O titular da assinatura é integralmente responsável pela guarda dessa senha e pela supervisão para impedir o acesso por menores de idade em seu domicílio.
      </p>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white">5. Responsabilidade pelo Catálogo e Propriedade Intelectual</h3>
      <p>
        A interface, o design e os recursos técnicos do aplicativo são protegidos por direitos de propriedade intelectual. O administrador responsável pela operação do painel responde integralmente pela procedência, curadoria e autorização dos fluxos de mídia e metadados cadastrados no catálogo.
      </p>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white">6. Modificações, Legislação e Suporte</h3>
      <p>
        Estes Termos de Uso podem ser atualizados periodicamente para refletir melhorias técnicas ou adequações legais, passando a valer a partir de sua publicação no aplicativo. Estes Termos são regidos pelas leis da República Federativa do Brasil.
      </p>
      <p>
        Suporte ao usuário e dúvidas pelo{' '}
        <a
          href={SUPPORT_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-[#F97316] hover:underline"
        >
          WhatsApp {SUPPORT_WHATSAPP_LABEL}
        </a>{' '}
        ou pelo e-mail de contato do suporte:{' '}
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="font-semibold text-[#F97316] hover:underline"
        >
          {SUPPORT_EMAIL}
        </a>
        .
      </p>
    </section>
  </div>
);

export const TermsOfUseModal: React.FC<TermsOfUseModalProps> = ({
  onClose,
  fullPage = false,
}) => {
  if (fullPage) {
    return (
      <div className="min-h-screen bg-[#060D1A] text-slate-100 flex flex-col">
        <header className="flex items-center justify-between gap-4 px-6 py-5 border-b border-[#112340] bg-[#040914]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#112A4F] border border-[#1E447A] text-[#F97316]">
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-white">Termos de Uso</h1>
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
            <TermsOfUseContent />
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
      aria-labelledby="terms-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[#0A162B] border border-[#1E3B68] shadow-2xl">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#183159] bg-[#071122]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#132C54] border border-[#224A87] text-[#F97316] shrink-0">
              <Scale className="h-4 w-4" />
            </div>
            <div>
              <h2 id="terms-modal-title" className="font-display text-base font-bold text-white">
                Termos de Uso
              </h2>
              <p className="text-[11px] text-slate-400">LINKCERTO TV HD · Condições Gerais</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Termos de Uso"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[#13294B] hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          <TermsOfUseContent />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-[#183159] bg-[#071122]">
          <a
            href="/termos.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-[#F97316] transition-colors"
          >
            <span>Abrir página pública (URL para Lojas/Roku)</span>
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
