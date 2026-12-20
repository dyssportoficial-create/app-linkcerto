import { ExternalLink, FileText, Lock, ShieldCheck, X } from 'lucide-react';
import React from 'react';

interface PrivacyPolicyModalProps {
  onClose: () => void;
  fullPage?: boolean;
}

export const PRIVACY_LAST_UPDATED = '14 de dezembro de 2026';
export const SUPPORT_WHATSAPP_URL = 'https://wa.me/5584996280261';
export const SUPPORT_WHATSAPP_LABEL = '(84) 99628-0261';
export const SUPPORT_EMAIL = 'dyssportoficial@gmail.com';

export const PrivacyPolicyContent: React.FC = () => (
  <div className="space-y-6 text-sm text-slate-300 leading-relaxed">
    <div className="rounded-xl bg-[#060D1A] border border-[#183159] p-4 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-3">
      <div>
        <span className="font-semibold text-white">LINKCERTO TV HD</span> · Política de Privacidade e Proteção de Dados (LGPD)
      </div>
      <span className="font-mono-tabular text-slate-400">
        Atualizada em {PRIVACY_LAST_UPDATED}
      </span>
    </div>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-[#F97316] shrink-0" />
        <span>1. Controlador e Finalidade</span>
      </h3>
      <p>
        Esta Política de Privacidade descreve como o aplicativo <strong>LINKCERTO TV HD</strong> (disponível para Web, Roku TV, Android TV, TV Box e dispositivos móveis) coleta, utiliza, armazena e protege informações necessárias para autenticação de assinantes, exibição do catálogo autorizado e segurança da plataforma, em conformidade com a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 — LGPD).
      </p>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white">2. Dados Coletados</h3>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>
          <strong>Dados de Assinatura e Acesso:</strong> nome de exibição, nome de usuário (login), senha armazenada exclusivamente em formato criptografado (hash seguro, nunca em texto puro), data de validade do plano, status da conta e limite de dispositivos simultâneos.
        </li>
        <li>
          <strong>Dados Técnicos de Sessão e Dispositivo:</strong> identificador do aparelho e perfil selecionado (ex.: Roku TV, Android TV, TV Box ou navegador Web), data de login e último acesso para controlar o limite de telas contratadas e permitir a desconexão remota de dispositivos.
        </li>
        <li>
          <strong>Preferências de Reprodução:</strong> itens favoritados, histórico recente e tempo de retomada (&ldquo;Continue assistindo&rdquo;) vinculados apenas à sua conta.
        </li>
        <li>
          <strong>Acesso Administrativo:</strong> para administradores do painel, utiliza-se autenticação via Google (Firebase Authentication) apenas para validar o e-mail autorizado a gerenciar o catálogo e os assinantes.
        </li>
      </ul>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white">3. Como os Dados São Utilizados</h3>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>Autenticar o assinante e liberar o acesso ao catálogo de canais ao vivo, filmes e séries.</li>
        <li>Garantir o limite simultâneo de dispositivos e impedir acessos não autorizados ou uso compartilhado indevido.</li>
        <li>Aplicar proteção por senha em canais com classificação adulta (+18), quando configurada pelo administrador.</li>
        <li>Registrar eventos operacionais de segurança (como login e autorização de reprodução) para prevenção a fraudes e suporte técnico.</li>
        <li>Manter compatibilidade técnica na reprodução de transmissões HLS/M3U8 sem comercializar dados de visualização.</li>
      </ul>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
        <Lock className="h-4 w-4 text-[#F97316] shrink-0" />
        <span>4. Armazenamento, Segurança e Compartilhamento</span>
      </h3>
      <p>
        Os dados são armazenados no banco de dados Google Cloud Firestore protegido por regras rigorosas de controle de acesso e tráfego criptografado (HTTPS/TLS). Na Roku TV e nos navegadores, identificadores técnicos essenciais de sessão podem ser guardados localmente no dispositivo apenas para manter o aplicativo autenticado ou lembrar o perfil do aparelho.
      </p>
      <p>
        O <strong>LINKCERTO TV HD não vende, aluga ou compartilha</strong> seus dados pessoais ou histórico de reprodução com terceiros para fins publicitários ou comerciais.
      </p>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white">5. Retenção e Direitos do Titular (LGPD)</h3>
      <p>
        Os dados permanecem armazenados enquanto a assinatura estiver ativa ou pelo período necessário para auditoria de segurança e obrigações legais. A qualquer momento, o titular pode:
      </p>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>Consultar sessões ativas e desconectar dispositivos diretamente na aba <strong>Minha Conta</strong> do aplicativo.</li>
        <li>Solicitar confirmação, correção, bloqueio ou exclusão de seus dados cadastrais junto ao administrador responsável.</li>
      </ul>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white">6. Conteúdo +18 e Menores de Idade</h3>
      <p>
        A criação de contas é realizada exclusivamente por administradores para usuários autorizados. Canais adultos (+18) contam com suporte a bloqueio individual por senha para evitar acesso indevido por menores no ambiente familiar.
      </p>
    </section>

    <section className="space-y-2">
      <h3 className="font-display text-base font-bold text-white">7. Suporte e Dúvidas sobre Privacidade</h3>
      <p>
        Para suporte técnico, atendimento ao assinante ou solicitações previstas na LGPD, entre em contato pelo{' '}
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

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({
  onClose,
  fullPage = false,
}) => {
  if (fullPage) {
    return (
      <div className="min-h-screen bg-[#060D1A] text-slate-100 flex flex-col">
        <header className="flex items-center justify-between gap-4 px-6 py-5 border-b border-[#112340] bg-[#040914]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#112A4F] border border-[#1E447A] text-[#F97316]">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-white">
                Política de Privacidade
              </h1>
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
            <PrivacyPolicyContent />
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
      aria-labelledby="privacy-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[#0A162B] border border-[#1E3B68] shadow-2xl">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#183159] bg-[#071122]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#132C54] border border-[#224A87] text-[#F97316] shrink-0">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <h2 id="privacy-modal-title" className="font-display text-base font-bold text-white">
                Política de Privacidade
              </h2>
              <p className="text-[11px] text-slate-400">LINKCERTO TV HD · LGPD</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Política de Privacidade"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[#13294B] hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          <PrivacyPolicyContent />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-[#183159] bg-[#071122]">
          <a
            href="/privacidade.html"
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
