import { MeetingPart, MeetingSection, MeetingType, TimerSettings } from './types';

export const SECTION_LABELS: Record<MeetingSection, string> = {
  abertura: 'Abertura',
  tesouros: 'Tesouros da Palavra de Deus',
  ministerio: 'Faça Seu Melhor no Ministério',
  vida_crista: 'Nossa Vida Cristã',
  discurso_publico: 'Discurso Público',
  sentinela: 'Estudo de A Sentinela',
  encerramento: 'Encerramento',
};

export const SECTION_ACCENTS: Record<MeetingSection, string> = {
  abertura: 'text-[#18171C]/75 dark:text-[#F4F4F6]/75',
  tesouros: 'text-[#007670] dark:text-[#4FD1C5]',
  ministerio: 'text-[#A67000] dark:text-[#F0B43A]',
  vida_crista: 'text-[#961526] dark:text-[#F87171]',
  discurso_publico: 'text-[#2756CA] dark:text-[#7AA2FF]',
  sentinela: 'text-[#244437] dark:text-[#5EC498]',
  encerramento: 'text-[#18171C]/75 dark:text-[#F4F4F6]/75',
};

export const DEFAULT_SETTINGS: TimerSettings = {
  warningThresholdSeconds: 10,
  autoTimeChairmanParts: false,
  autoStartMeetingOnSchedule: true,
  autoStartWhenUserIsChairman: true,
  chairmanUserName: '',
  midweekDay: 'Quinta-feira',
  midweekStartTime: '19:30',
  weekendDay: 'Domingo',
  weekendStartTime: '09:30',
  soundAlertOnExpire: false,
  keepScreenAwake: true,
};

let partIdCounter = 0;

export function createPart(
  partial: Omit<
    MeetingPart,
    'id' | 'actualSeconds' | 'completed' | 'originalDurationSeconds'
  > & { id?: string }
): MeetingPart {
  partIdCounter += 1;
  return {
    id: partial.id || `part-${partIdCounter}`,
    partNumber: partial.partNumber,
    section: partial.section,
    title: partial.title,
    assignee: partial.assignee,
    assistant: partial.assistant,
    durationSeconds: partial.durationSeconds,
    originalDurationSeconds: partial.durationSeconds,
    actualSeconds: 0,
    completed: false,
    isChairmanPart: partial.isChairmanPart ?? false,
    isSpecialCircuitOverseer: partial.isSpecialCircuitOverseer ?? false,
    isInfoOnly: partial.isInfoOnly ?? false,
  };
}

export function createDefaultMidweekParts(): MeetingPart[] {
  return [
    createPart({
      id: 'mw-open',
      section: 'abertura',
      title: 'Cântico Inicial, Oração e Comentários Iniciais',
      assignee: 'Presidente da Reunião',
      durationSeconds: 5 * 60,
      isChairmanPart: true,
    }),
    createPart({
      id: 'mw-tesouros-1',
      section: 'tesouros',
      title: 'Discurso',
      assignee: 'Orador Designado',
      durationSeconds: 10 * 60,
    }),
    createPart({
      id: 'mw-tesouros-2',
      section: 'tesouros',
      title: 'Joias Espirituais',
      assignee: 'Dirigente Designado',
      durationSeconds: 10 * 60,
    }),
    createPart({
      id: 'mw-tesouros-3',
      section: 'tesouros',
      title: 'Leitura da Bíblia',
      assignee: 'Estudante Designado',
      durationSeconds: 4 * 60,
    }),
    createPart({
      id: 'mw-trans-1',
      section: 'ministerio',
      title: 'Conselhos e Transição do Presidente',
      assignee: 'Presidente da Reunião',
      durationSeconds: 1 * 60,
      isChairmanPart: true,
    }),
    createPart({
      id: 'mw-min-1',
      section: 'ministerio',
      title: 'Iniciando Conversas',
      assignee: 'Estudante 1',
      assistant: 'Ajudante 1',
      durationSeconds: 3 * 60,
    }),
    createPart({
      id: 'mw-min-2',
      section: 'ministerio',
      title: 'Cultivando o Interesse',
      assignee: 'Estudante 2',
      assistant: 'Ajudante 2',
      durationSeconds: 4 * 60,
    }),
    createPart({
      id: 'mw-min-3',
      section: 'ministerio',
      title: 'Fazendo Discípulos',
      assignee: 'Estudante 3',
      assistant: 'Ajudante 3',
      durationSeconds: 5 * 60,
    }),
    createPart({
      id: 'mw-trans-2',
      section: 'vida_crista',
      title: 'Transição e Cântico Intermediário',
      assignee: 'Presidente da Reunião',
      durationSeconds: 4 * 60,
      isChairmanPart: true,
    }),
    createPart({
      id: 'mw-vc-1',
      section: 'vida_crista',
      title: 'Necessidades Locais / Parte Nossa Vida Cristã',
      assignee: 'Ancião / Servo Designado',
      durationSeconds: 15 * 60,
    }),
    createPart({
      id: 'mw-vc-2',
      section: 'vida_crista',
      title: 'Estudo Bíblico de Congregação',
      assignee: 'Dirigente',
      assistant: 'Leitor',
      durationSeconds: 30 * 60,
    }),
    createPart({
      id: 'mw-close',
      section: 'encerramento',
      title: 'Comentários Finais, Cântico e Oração',
      assignee: 'Presidente da Reunião',
      durationSeconds: 6 * 60,
      isChairmanPart: true,
    }),
  ];
}

export function createDefaultWeekendParts(): MeetingPart[] {
  return [
    createPart({
      id: 'we-open',
      section: 'abertura',
      title: 'Cântico Inicial, Oração e Anúncios Iniciais',
      assignee: 'Presidente da Reunião',
      durationSeconds: 5 * 60,
      isChairmanPart: true,
    }),
    createPart({
      id: 'we-talk',
      section: 'discurso_publico',
      title: 'Discurso Público',
      assignee: 'Orador Visitante / Local',
      durationSeconds: 30 * 60,
    }),
    createPart({
      id: 'we-trans',
      section: 'sentinela',
      title: 'Cântico Intermediário e Transição',
      assignee: 'Presidente da Reunião',
      durationSeconds: 4 * 60,
      isChairmanPart: true,
    }),
    createPart({
      id: 'we-watchtower',
      section: 'sentinela',
      title: 'Estudo de A Sentinela',
      assignee: 'Dirigente de A Sentinela',
      assistant: 'Leitor',
      durationSeconds: 60 * 60,
    }),
    createPart({
      id: 'we-close',
      section: 'encerramento',
      title: 'Comentários Finais, Cântico e Oração',
      assignee: 'Presidente da Reunião',
      durationSeconds: 6 * 60,
      isChairmanPart: true,
    }),
  ];
}

export function createBlankMeetingParts(type: MeetingType): MeetingPart[] {
  if (type === 'midweek') {
    return [
      createPart({
        section: 'abertura',
        title: 'Comentários Iniciais',
        assignee: 'Presidente',
        durationSeconds: 1 * 60,
        isChairmanPart: true,
      }),
      createPart({
        section: 'tesouros',
        title: 'Nova Parte — Tesouros',
        assignee: 'Designado',
        durationSeconds: 10 * 60,
      }),
      createPart({
        section: 'encerramento',
        title: 'Comentários Finais',
        assignee: 'Presidente',
        durationSeconds: 3 * 60,
        isChairmanPart: true,
      }),
    ];
  }
  return [
    createPart({
      section: 'discurso_publico',
      title: 'Discurso Público',
      assignee: 'Orador',
      durationSeconds: 30 * 60,
    }),
    createPart({
      section: 'sentinela',
      title: 'Estudo de A Sentinela',
      assignee: 'Dirigente',
      assistant: 'Leitor',
      durationSeconds: 60 * 60,
    }),
  ];
}

export const SAMPLE_HOURGLASS_MIDWEEK = `Reunião Nossa Vida e Ministério Cristão - 14 de Dezembro
Presidente: Carlos Eduardo Silva

Comentários Iniciais (1 min) - Carlos Eduardo Silva

TESOUROS DA PALAVRA DE DEUS
1. A verdadeira sabedoria vem de Deus (10 min) - Ricardo Almeida
2. Joias Espirituais (10 min) - Marcelo Augusto
3. Leitura da Bíblia (4 min) - Lucas Henrique

FAÇA SEU MELHOR NO MINISTÉRIO
4. Iniciando conversas (3 min) - Mariana Costa / Ajudante: Beatriz Santos
5. Cultivando o interesse (4 min) - Rafael Oliveira / Ajudante: João Pedro
6. Fazendo discípulos (5 min) - Fernanda Lima / Ajudante: Ana Paula

NOSSA VIDA CRISTÃ
7. Como usar o tempo com sabedoria (15 min) - Thiago Nogueira
8. Estudo Bíblico de Congregação (30 min) - Roberto Mendes / Leitor: André Luiz

Comentários Finais (3 min) - Carlos Eduardo Silva`;

export const SAMPLE_HOURGLASS_WEEKEND = `Reunião do Fim de Semana - 17 de Dezembro
Presidente: Paulo Henrique Costa

Discurso Público (30 min) - Tema: Você confia nas promessas de Deus? - Orador: Marcos Antônio Ferreira
Estudo de A Sentinela (60 min) - Tema: Continue firme até o fim - Dirigente: Gabriel Souza / Leitor: Daniel Pereira`;
