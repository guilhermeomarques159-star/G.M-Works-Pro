import { GoogleGenAI, Type } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const SYSTEM_INSTRUCTION = `Você é um extrator especialista de programações de reuniões congregacionais exportadas ou impressas do sistema Hourglass (Testemunhas de Jeová).
Analise TODO o conteúdo enviado (PDF completo, texto, HTML ou CSV) e extraia TODAS as reuniões e TODAS as semanas encontradas, preservando datas, temas, seções, designados, ajudantes/leitores e tempos em minutos.

Regras obrigatórias de datas e semanas:
1. Considere que toda semana começa na SEGUNDA-FEIRA e termina no DOMINGO.
2. Para cada reunião encontrada no documento, determine:
   - "meetingType": "midweek" (Reunião do Meio de Semana / Nossa Vida e Ministério Cristão) ou "weekend" (Reunião do Fim de Semana / Discurso Público e A Sentinela).
   - "meetingDateISO": data exata daquela reunião no formato YYYY-MM-DD (se houver data específica no cabeçalho, ex: 2026-12-10 ou 2026-12-13). Se houver apenas o intervalo da semana (ex: "7-13 de dezembro"), use a data aproximada dentro daquela semana.
   - "weekStartISO": data da SEGUNDA-FEIRA daquela semana no formato YYYY-MM-DD.
   - "weekEndISO": data do DOMINGO daquela semana no formato YYYY-MM-DD.
   - "dateLabel": obrigatoriamente a data da reunião combinada com a leitura bíblica semanal ou texto/tema da semana encontrado no cabeçalho, separados por " | " (ex: "10 de dezembro de 2026 | EZEQUIEL 3-4" no Meio de Semana, ou "13 de dezembro de 2026 | Tema da Sentinela ou Discurso" no Fim de Semana). Se não houver leitura bíblica explícita, inclua o tema principal da semana junto à data.
3. Se um PDF tiver programação de várias semanas (ex: o mês inteiro) ou tiver Meio de Semana e Fim de Semana na mesma página/semana, retorne CADA reunião como um item separado no array "meetings" para que todas as designações sejam coletadas sem perder nenhuma informação.
4. Classifique cada parte na seção correta:
   - Para "midweek": "abertura", "tesouros", "ministerio", "vida_crista", "encerramento".
   - Para "weekend": "abertura", "discurso_publico", "sentinela", "encerramento".
5. Extraia o título/tema da parte, o nome completo do designado principal (orador, estudante, dirigente, presidente), o nome do ajudante ou leitor (se houver; caso contrário omita/vazio), e o tempo em minutos ("durationMinutes").
6. Marque "isChairmanPart" = true apenas para falas do presidente (comentários iniciais, conselhos/transições, comentários finais, cânticos/oração).`;

export async function POST(req: NextRequest) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY não configurada no servidor.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const {
      content,
      fileBase64,
      mimeType,
      currentDateISO,
      currentWeekStartISO,
      currentWeekEndISO,
    } = body as {
      content?: string;
      fileBase64?: string;
      mimeType?: string;
      currentDateISO?: string;
      currentWeekStartISO?: string;
      currentWeekEndISO?: string;
    };

    if (!content && !fileBase64) {
      return NextResponse.json(
        { error: 'Nenhum conteúdo ou arquivo enviado para extração.' },
        { status: 400 }
      );
    }

    const weekContextText = currentDateISO
      ? `Data atual do usuário: ${currentDateISO}. Semana atual (Segunda a Domingo): ${currentWeekStartISO} até ${currentWeekEndISO}. Extraia TODAS as reuniões encontradas no documento com suas datas exatas.`
      : 'Extraia TODAS as reuniões encontradas no documento com suas datas exatas.';

    const partsPayload: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [];

    if (fileBase64 && mimeType) {
      partsPayload.push({
        inlineData: {
          mimeType,
          data: fileBase64,
        },
      });
      partsPayload.push({
        text: `${weekContextText}\nAnalise todas as páginas deste PDF do Hourglass e colete todas as designações de Meio de Semana e Fim de Semana.`,
      });
    } else if (content) {
      partsPayload.push({
        text: `${weekContextText}\nAnalise o seguinte conteúdo do Hourglass e colete todas as designações:\n\n${content}`,
      });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts: partsPayload },
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            meetings: {
              type: Type.ARRAY,
              description:
                'Lista de todas as reuniões extraídas do documento (Meio de Semana e/ou Fim de Semana de cada semana).',
              items: {
                type: Type.OBJECT,
                properties: {
                  meetingType: {
                    type: Type.STRING,
                    description: 'Deve ser "midweek" ou "weekend".',
                  },
                  dateLabel: {
                    type: Type.STRING,
                    description:
                      'Data completa da reunião combinada com a leitura bíblica ou texto/tema da semana separados por " | " (ex: "10 de dezembro de 2026 | EZEQUIEL 3-4").',
                  },
                  meetingDateISO: {
                    type: Type.STRING,
                    description: 'Data da reunião em YYYY-MM-DD.',
                  },
                  weekStartISO: {
                    type: Type.STRING,
                    description:
                      'Segunda-feira da semana dessa reunião em YYYY-MM-DD.',
                  },
                  weekEndISO: {
                    type: Type.STRING,
                    description:
                      'Domingo da semana dessa reunião em YYYY-MM-DD.',
                  },
                  parts: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        section: {
                          type: Type.STRING,
                          description:
                            'Uma de: abertura, tesouros, ministerio, vida_crista, discurso_publico, sentinela, encerramento.',
                        },
                        title: {
                          type: Type.STRING,
                          description: 'Título ou tema da parte.',
                        },
                        assignee: {
                          type: Type.STRING,
                          description:
                            'Nome do designado principal (orador, estudante ou dirigente).',
                        },
                        assistant: {
                          type: Type.STRING,
                          description:
                            'Nome do ajudante ou leitor, se houver.',
                        },
                        durationMinutes: {
                          type: Type.INTEGER,
                          description: 'Duração padrão da parte em minutos.',
                        },
                        isChairmanPart: {
                          type: Type.BOOLEAN,
                          description:
                            'True se for fala/transição do presidente ou cântico/oração.',
                        },
                      },
                      required: [
                        'section',
                        'title',
                        'assignee',
                        'durationMinutes',
                      ],
                    },
                  },
                },
                required: ['meetingType', 'dateLabel', 'parts'],
              },
            },
          },
          required: ['meetings'],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(jsonText) as {
      meetings?: Array<{
        meetingType?: string;
        dateLabel?: string;
        meetingDateISO?: string;
        weekStartISO?: string;
        weekEndISO?: string;
        parts?: Array<{
          section?: string;
          title?: string;
          assignee?: string;
          assistant?: string;
          durationMinutes?: number;
          isChairmanPart?: boolean;
        }>;
      }>;
    };

    const normalizedMeetings = Array.isArray(parsed.meetings)
      ? parsed.meetings
          .filter((m) => Array.isArray(m.parts) && m.parts.length > 0)
          .map((m) => ({
            meetingType: (m.meetingType === 'weekend' ? 'weekend' : 'midweek') as
              | 'midweek'
              | 'weekend',
            dateLabel: m.dateLabel || 'Semana Importada',
            meetingDateISO: m.meetingDateISO || undefined,
            weekStartISO: m.weekStartISO || undefined,
            weekEndISO: m.weekEndISO || undefined,
            parts: (m.parts || []).map((p) => ({
              section: p.section || (m.meetingType === 'weekend' ? 'discurso_publico' : 'tesouros'),
              title: p.title || 'Parte da Reunião',
              assignee: p.assignee || 'A designar',
              assistant: p.assistant || undefined,
              durationSeconds:
                Math.max(1, Number(p.durationMinutes) || 5) * 60,
              isChairmanPart: Boolean(p.isChairmanPart),
            })),
          }))
      : [];

    const first = normalizedMeetings[0];

    return NextResponse.json({
      meetingType: first?.meetingType ?? 'midweek',
      dateLabel: first?.dateLabel ?? 'Semana Atual',
      parts: first?.parts ?? [],
      meetings: normalizedMeetings,
      source: 'ai',
    });
  } catch (error) {
    console.error('Erro ao analisar programação do Hourglass:', error);
    const message =
      error instanceof Error ? error.message : 'Falha ao processar com IA.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
