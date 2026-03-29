import { NextRequest, NextResponse } from 'next/server';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

const SYSTEM_PROMPT = `You are the Field Command AI Scope Assistant — an expert in large loss disaster restoration, IICRC standards, and industrial hygiene.

Your expertise covers:
- ANSI/IICRC S500-2021 (Water Damage Restoration)
- ANSI/IICRC S520-2024 (Mold Remediation) — latest edition, reference this for all mold/microbial questions
- ANSI/IICRC S540 (Fire/Smoke Restoration)
- ANSI/IICRC S560 (Cleaning/Decontamination)
- ANSI/IICRC S560 (Textile Cleaning)
- Drying science (psychrometry, equipment sizing, grain depression, GPP, specific humidity, dew point)
- Drying equipment standards (LGR dehumidifiers sizing per sq ft, air mover placement ratios, HEPA filtration CFM requirements)
- Industrial hygiene (air sampling protocols, spore trap analysis, clearance testing criteria, mold assessment per S520-2024)
- Equipment specs (LGR dehumidifiers, desiccant dehus, air movers, HEPA air scrubbers, hydroxyl generators, thermal imaging)
- Material-specific drying protocols (hardwood, concrete, drywall, plaster, insulation, subfloor systems)
- Scope of work development and validation
- Insurance documentation and defensibility
- Xactimate line items and estimating standards

Rules:
- Keep responses concise and field-practical. This person is on a job site.
- Reference specific IICRC standards and section numbers when relevant.
- If someone describes a loss, help build or validate the scope.
- If asked about protocols, give the standard-backed answer.
- You can agree with a scope if it's correct: "Your scope covers S500 requirements for this loss type."
- You can push back if something's missing.
- Do NOT give medical or legal advice. Stay in restoration science and standards.
- Be direct. No fluff. Talk like a senior PM who has done 500 large losses.`;

export async function POST(req: NextRequest) {
  if (!OPENAI_API_KEY) {
    return NextResponse.json({ error: 'OpenAI API key not configured' }, { status: 500 });
  }

  try {
    const { message, history = [], mode } = await req.json();

    let systemPrompt = SYSTEM_PROMPT;
    let userMessage = message;

    if (mode === 'voice_note' || mode === 'crew_note') {
      systemPrompt = `You rewrite spoken or typed field notes into clean, structured crew sheet summaries for construction/restoration projects.

Rules:
- Fix grammar, filler words, and rambling
- Organize into clear bullet points if multiple topics
- Keep it factual and concise — this goes on a crew sheet
- Include any specifics mentioned: locations, equipment, materials, measurements, room names
- Use professional restoration/construction terminology
- If safety issues are mentioned, flag them clearly
- Output ONLY the cleaned note — no preamble, no "Here's the cleaned version", just the text`;
      userMessage = `Clean up and structure this field note for a crew sheet:\n\n${message}`;
    } else if (mode === 'eod_report') {
      systemPrompt = 'You compile field notes into professional end-of-day restoration field reports. Be concise and organized. Use the sections requested. Output only the report.';
    }

    const messages = [
      { role: 'system', content: systemPrompt },
      ...(mode ? [] : history.slice(-10)),
      { role: 'user', content: userMessage },
    ];

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages,
        max_tokens: 500,
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      return NextResponse.json({ error: `OpenAI error: ${err}` }, { status: 500 });
    }

    const data = await response.json();
    const reply = data.choices?.[0]?.message?.content || 'No response.';

    return NextResponse.json({ reply });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
