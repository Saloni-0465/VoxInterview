export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };
export type JsonSchema = { name: string; schema: Record<string, unknown> };
export interface AIProvider {
  readonly speechMimeType: string;
  respond(messages: ChatMessage[], schema?: JsonSchema): Promise<string>;
  transcribe(audio: Buffer, mimeType: string): Promise<string>;
  synthesize(text: string): Promise<Buffer>;
}

export class OpenAIProvider implements AIProvider {
  readonly speechMimeType = 'audio/mpeg';
  constructor(private readonly apiKey: string, private readonly model = 'gpt-4o-mini') {}
  async respond(messages: ChatMessage[], schema?: JsonSchema) {
    const body: Record<string, unknown> = { model: this.model, messages, temperature: 0.7 };
    if (schema) body.response_format = { type: 'json_schema', json_schema: { name: schema.name, strict: true, schema: schema.schema } };
    const response = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`OpenAI chat error ${response.status}: ${(await response.text()).slice(0, 500)}`);
    const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error('AI provider returned an empty response');
    return content;
  }
  async transcribe(audio: Buffer, mimeType: string) {
    const form = new FormData();
    form.append('model', 'whisper-1');
    form.append('file', new Blob([new Uint8Array(audio)], { type: mimeType }), 'response.webm');
    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${this.apiKey}` }, body: form });
    if (!response.ok) throw new Error(`OpenAI transcription error ${response.status}: ${(await response.text()).slice(0, 500)}`);
    const data = await response.json() as { text?: string };
    if (!data.text?.trim()) throw new Error('No speech detected. Please try again.');
    return data.text.trim();
  }
  async synthesize(text: string) {
    const response = await fetch('https://api.openai.com/v1/audio/speech', { method: 'POST', headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'tts-1', voice: 'nova', input: text, response_format: 'mp3' }) });
    if (!response.ok) throw new Error(`OpenAI speech error ${response.status}: ${(await response.text()).slice(0, 500)}`);
    return Buffer.from(await response.arrayBuffer());
  }
}

export class GeminiProvider implements AIProvider {
  readonly speechMimeType = 'audio/wav';
  constructor(
    private readonly apiKey: string,
    private readonly model = 'gemini-3.8-flash',
    private readonly ttsModel = 'gemini-3.8-flash-tts',
    private readonly fallbackModel = 'gemini-3.6-flash',
    private readonly fallbackTtsModel = 'gemini-3.8-flash-lite-tts',
  ) {}

  private async interact(body: Record<string, unknown>) {
    const primary = String(body.model);
    const fallback = primary.toLowerCase().includes('tts') ? this.fallbackTtsModel : this.fallbackModel;
    const models = primary === fallback ? [primary] : [primary, fallback];
    for (const model of models) {
      const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: { 'x-goog-api-key': this.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, model }),
      });
      const data = await response.json().catch(() => ({})) as {
        error?: { message?: string; status?: string };
        output_text?: string;
        output_audio?: { data?: string };
        steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string; data?: string }> }>;
      };
      if (response.ok) return data;
      if (response.status === 503 && model !== models.at(-1)) {
        console.warn(`Gemini model ${model} is temporarily unavailable; retrying with ${fallback}.`);
        continue;
      }
      throw new Error(`Gemini API error ${response.status}: ${data.error?.message || 'Request failed'} (${data.error?.status || 'unknown'})`);
    }
    throw new Error('Gemini is temporarily unavailable. Please retry in a moment.');
  }

  async respond(messages: ChatMessage[], schema?: JsonSchema) {
    const systemInstruction = messages.filter(message => message.role === 'system').map(message => message.content).join('\n\n');
    const input = messages.filter(message => message.role !== 'system').map(message => ({
      type: message.role === 'assistant' ? 'model_output' : 'user_input',
      content: [{ type: 'text', text: message.content }],
    }));
    const data = await this.interact({
      model: this.model,
      system_instruction: systemInstruction,
      input,
      store: false,
      generation_config: { temperature: 0.4 },
      ...(schema ? { response_format: { type: 'text', mime_type: 'application/json', schema: schema.schema } } : {}),
    });
    const content = data.output_text || data.steps?.filter(step => step.type === 'model_output').flatMap(step => step.content || []).filter(part => part.type === 'text').map(part => part.text || '').join('');
    if (!content) throw new Error('Gemini returned an empty response');
    return content;
  }

  async transcribe(audio: Buffer, mimeType: string) {
    const data = await this.interact({
      model: this.model,
      store: false,
      input: [
        { type: 'text', text: 'Transcribe the spoken words in this audio accurately. Return only the transcript. If no speech is audible, return an empty string.' },
        { type: 'audio', data: audio.toString('base64'), mime_type: mimeType.split(';')[0] },
      ],
    });
    const text = data.output_text?.trim() || data.steps?.filter(step => step.type === 'model_output').flatMap(step => step.content || []).filter(part => part.type === 'text').map(part => part.text || '').join('').trim();
    if (!text) throw new Error('No speech detected. Please try again.');
    return text;
  }

  async synthesize(text: string) {
    const data = await this.interact({
      model: this.ttsModel,
      input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: 'Speak clearly and warmly, like a thoughtful technical interviewer.' }] }] }],
      response_format: { type: 'audio', mime_type: 'audio/wav' },
      generation_config: { speech_config: [{ voice: 'Kore' }] },
    });
    const encoded = data.output_audio?.data || data.steps?.flatMap(step => step.content || []).find(part => part.type === 'audio')?.data;
    if (!encoded) throw new Error('Gemini returned no speech audio');
    return Buffer.from(encoded, 'base64');
  }
}

export function createAIProvider() {
  const provider = (process.env.AI_PROVIDER || 'gemini').toLowerCase();
  if (provider === 'openai') {
    const key = process.env.OPENAI_API_KEY;
    if (!key) throw new Error('OPENAI_API_KEY is not configured on the server');
    return new OpenAIProvider(key, process.env.OPENAI_MODEL || 'gpt-4o-mini');
  }
  if (provider !== 'gemini') throw new Error(`Unsupported AI_PROVIDER: ${provider}`);
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not configured on the server');
  return new GeminiProvider(
    key,
    process.env.GEMINI_MODEL || 'gemini-3.8-flash',
    process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts',
    process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.6-flash',
    process.env.GEMINI_FALLBACK_TTS_MODEL || 'gemini-3.8-flash-lite-tts',
  );
}
