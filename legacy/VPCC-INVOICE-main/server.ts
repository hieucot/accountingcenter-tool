import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Global error prevention to safeguard against uncaught exceptions in production
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

// AI Studio environment constraint: dev server and production app-container run on port 3000.
// In Cloud Run multi-container setups, Nginx sidecar runs on port 8080 and proxies to port 3000.
// app-container must ONLY bind to port 3000.
const PORT = Number(process.env.DEFAULT_APP_PORT || process.env.APP_PORT || 3000);

const app = express();

// Health check endpoints for Cloud Run ingress, container liveness & readiness probes
app.get(['/health', '/_health', '/healthz', '/api/health'], (_req, res) => {
  res.status(200).json({ status: 'ok', uptime: process.uptime(), timestamp: new Date().toISOString() });
});

// Body parser with high limit for image payloads (50mb)
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

/**
 * Check if a Gemini API error is temporary and can be retried (503, 429, unavailable, socket timeout)
 */
function isRetryableGeminiError(err: any): boolean {
  if (!err) return false;
  const msg = String(err?.message || err?.status || err?.code || JSON.stringify(err));
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNRESET') ||
    msg.includes('socket hang up')
  );
}

// Helper function to get Gemini client: accepts user custom key or falls back to system GEMINI_API_KEY
function getGenAIClient(clientKey?: string) {
  const activeKey =
    clientKey?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim();

  if (!activeKey) {
    throw new Error('Chưa có Gemini API Key. Vui lòng bấm [Nhập Gemini Key] trên góc phải để sử dụng.');
  }
  return new GoogleGenAI({
    apiKey: activeKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Endpoint to test/validate a Gemini API key
 */
app.post('/api/validate-gemini-key', async (req, res) => {
  try {
    const { apiKey } = req.body;
    const client = getGenAIClient(apiKey);
    let testRes;
    const testModels = ['gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-3-flash-preview', 'gemini-3.8-flash'];
    let lastErr: any = null;
    for (const m of testModels) {
      try {
        testRes = await client.models.generateContent({
          model: m,
          contents: 'Ping test. Reply with "OK".',
        });
        if (testRes) break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!testRes) throw lastErr || new Error('Không thể kiểm tra API Key');
    return res.json({ success: true, message: 'API Key hợp lệ!', test: testRes.text });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || 'API Key không hợp lệ.' });
  }
});

/**
 * Endpoint for extracting text from a user-selected cropped region
 */
app.post('/api/extract-crop-text', async (req, res) => {
  try {
    const { imageBase64, mimeType = 'image/jpeg', apiKey } = req.body;
    const clientHeaderKey = req.headers['x-gemini-key'] as string | undefined;
    const activeApiKey = apiKey || clientHeaderKey;

    if (!imageBase64) {
      return res.status(400).json({ error: 'Hình ảnh bị thiếu.' });
    }

    const ai = getGenAIClient(activeApiKey);
    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');

    const candidateModels = [
      'gemini-3.1-flash-lite',
      'gemini-3.8-flash',
      'gemini-flash-latest',
    ];

    let lastError: any = null;
    let response: any = null;

    for (const modelName of candidateModels) {
      const isLite = modelName.includes('lite');
      const is38 = modelName.includes('3.8');

      const config: any = {};
      if (isLite) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
      } else if (is38) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      const maxAttempts = 2;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          response = await ai.models.generateContent({
            model: modelName,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: cleanBase64,
                  },
                },
                {
                  text: 'Hãy đọc và sao chép chính xác toàn bộ chữ, con số, thông tin trong vùng ảnh đã cắt này. Không giải thích, không thêm ghi chú, chỉ trả về nội dung văn bản nguyên bản đã nhận diện.',
                },
              ],
            },
            config,
          });
          if (response && response.text) break;
        } catch (err: any) {
          lastError = err;
          if (attempt < maxAttempts && isRetryableGeminiError(err)) {
            await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
          } else {
            break;
          }
        }
      }
      if (response && response.text) break;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    if (!response || !response.text) {
      throw lastError || new Error('Không thể đọc chữ từ vùng ảnh đã chọn.');
    }

    // Clean up any extraneous markdown wrap if any
    let cleanedText = response.text.trim();
    if (cleanedText.startsWith('```') && cleanedText.endsWith('```')) {
      cleanedText = cleanedText.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '').trim();
    }

    return res.json({
      success: true,
      text: cleanedText,
    });
  } catch (error: any) {
    console.error('Error in /api/extract-crop-text:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Lỗi khi trích xuất chữ từ vùng chọn.',
    });
  }
});

/**
 * Endpoint for Google Lens style text detection with bounding boxes [ymin, xmin, ymax, xmax]
 */
app.post('/api/detect-lens-text', async (req, res) => {
  try {
    const { imageBase64, mimeType = 'image/jpeg', apiKey } = req.body;
    const clientHeaderKey = req.headers['x-gemini-key'] as string | undefined;
    const activeApiKey = apiKey || clientHeaderKey;

    if (!imageBase64) {
      return res.status(400).json({ error: 'Hình ảnh bị thiếu.' });
    }

    const ai = getGenAIClient(activeApiKey);
    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');

    const candidateModels = [
      'gemini-3.1-flash-lite',
      'gemini-3.8-flash',
      'gemini-flash-latest',
    ];

    let lastError: any = null;
    let response: any = null;

    const systemInstruction = `Bạn là hệ thống Google Lens OCR chuyên nhận diện văn bản trong tài liệu công chứng, hợp đồng hoặc thẻ CCCD.
Nhiệm vụ: Phát hiện văn bản hiển thị trong ảnh và trả về "fullText" định dạng có xuống dòng (\\n) đầy đủ theo đúng bố cục văn bản gốc.`;

    const promptText = `Hãy nhận diện toàn bộ văn bản trong ảnh này, trả về "fullText" giữ nguyên định dạng xuống dòng như tài liệu gốc và danh sách "items" kèm tọa độ box_2d.`;

    for (const modelName of candidateModels) {
      const isLite = modelName.includes('lite');
      const is38 = modelName.includes('3.8');

      const config: any = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            fullText: {
              type: Type.STRING,
              description: 'Toàn bộ nội dung văn bản trong tài liệu',
            },
            items: {
              type: Type.ARRAY,
              description: 'Danh sách các dòng chữ kèm tọa độ box_2d [ymin, xmin, ymax, xmax] (0 - 1000)',
              items: {
                type: Type.OBJECT,
                properties: {
                  text: { type: Type.STRING, description: 'Nội dung chữ' },
                  box_2d: {
                    type: Type.ARRAY,
                    items: { type: Type.NUMBER },
                    description: '[ymin, xmin, ymax, xmax] thang điểm 0-1000',
                  },
                },
                required: ['text', 'box_2d'],
              },
            },
          },
          required: ['items'],
        },
      };

      if (isLite) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
      } else if (is38) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      const maxAttempts = 2;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          console.log(`Detecting Lens text with model: ${modelName} (attempt ${attempt}/${maxAttempts})...`);
          response = await ai.models.generateContent({
            model: modelName,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: cleanBase64,
                  },
                },
                { text: promptText },
              ],
            },
            config,
          });
          if (response && response.text) break;
        } catch (err: any) {
          lastError = err;
          console.warn(`Model ${modelName} attempt ${attempt} failed for Lens text:`, err?.message || err);
          if (attempt < maxAttempts && isRetryableGeminiError(err)) {
            await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
          } else {
            break;
          }
        }
      }

      if (response && response.text) break;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    if (!response || !response.text) {
      throw lastError || new Error('Không thể nhận diện văn bản Google Lens.');
    }

    let parsed = JSON.parse(response.text);
    return res.json({
      success: true,
      data: parsed,
    });
  } catch (error: any) {
    console.error('Error in /api/detect-lens-text:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Lỗi khi nhận diện văn bản Google Lens.',
    });
  }
});

/**
 * Endpoint for extracting Notary Contract & CCCD Dossier information using Gemini Vision
 */
app.post('/api/extract-dossier', async (req, res) => {
  try {
    const { imageBase64, mimeType = 'image/jpeg', buyerNameHint, apiKey } = req.body;
    const clientHeaderKey = req.headers['x-gemini-key'] as string | undefined;
    const activeApiKey = apiKey || clientHeaderKey;

    if (!imageBase64) {
      return res.status(400).json({ error: 'Hình ảnh không hợp lệ hoặc bị thiếu.' });
    }

    const ai = getGenAIClient(activeApiKey);

    let finalBase64 = imageBase64;
    let finalMimeType = mimeType || 'image/jpeg';

    if (imageBase64.startsWith('data:')) {
      const match = imageBase64.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        finalMimeType = match[1];
        finalBase64 = match[2];
      } else {
        const commaIdx = imageBase64.indexOf(',');
        if (commaIdx !== -1) {
          const header = imageBase64.substring(0, commaIdx);
          const dataPart = imageBase64.substring(commaIdx + 1);
          if (header.includes('svg+xml')) {
            finalMimeType = 'image/svg+xml';
            if (header.includes('base64')) {
              finalBase64 = dataPart;
            } else {
              const decodedSvg = decodeURIComponent(dataPart);
              finalBase64 = Buffer.from(decodedSvg, 'utf-8').toString('base64');
            }
          } else {
            finalBase64 = Buffer.from(decodeURIComponent(dataPart), 'utf-8').toString('base64');
          }
        }
      }
    } else if (imageBase64.trim().startsWith('<svg')) {
      finalMimeType = 'image/svg+xml';
      finalBase64 = Buffer.from(imageBase64, 'utf-8').toString('base64');
    } else {
      finalBase64 = imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
    }

/**
 * Standardize contract description for notary invoice
 * Enforces requirement: when there is husband and wife, format strictly as:
 * "Phí công chứng [Tên HĐ] giữa vợ chồng ông [Tên chồng] cùng bà [Tên vợ] với [Bên B]"
 */
function standardizeContractDesc(desc: string): string {
  if (!desc || typeof desc !== 'string') return desc || '';
  let text = desc.trim();

  // Pattern 1: 'giữa bà Y và/cùng chồng là ông X với' -> 'giữa vợ chồng ông X cùng bà Y với'
  text = text.replace(
    /giữa\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(?:và|cùng)\s+chồng(?:\s+là)?\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(với|đối\s+với|cho\b)/i,
    (m, p1, p2, p3) => 'giữa vợ chồng ông ' + p2.trim().replace(/^(?:ông|bà)\s+/i, '') + ' cùng bà ' + p1.trim().replace(/^(?:ông|bà)\s+/i, '') + ' ' + p3
  );

  // Pattern 2: 'giữa ông X và/cùng vợ là bà Y với' -> 'giữa vợ chồng ông X cùng bà Y với'
  text = text.replace(
    /giữa\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(?:và|cùng)\s+vợ(?:\s+là)?\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(với|đối\s+với|cho\b)/i,
    (m, p1, p2, p3) => 'giữa vợ chồng ông ' + p1.trim().replace(/^(?:ông|bà)\s+/i, '') + ' cùng bà ' + p2.trim().replace(/^(?:ông|bà)\s+/i, '') + ' ' + p3
  );

  // Pattern 3: 'giữa vợ chồng (ông X) (và/với/,/cùng) (bà Y) với' -> 'giữa vợ chồng ông X cùng bà Y với'
  text = text.replace(
    /giữa\s+vợ\s+chồng\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s*(?:,|và|với|cùng)\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(với|đối\s+với|cho\b)/i,
    (m, p1, p2, p3) => 'giữa vợ chồng ông ' + p1.trim().replace(/^(?:ông|bà)\s+/i, '') + ' cùng bà ' + p2.trim().replace(/^(?:ông|bà)\s+/i, '') + ' ' + p3
  );

  // Pattern 4: Bên B có 'với bà Y cùng chồng là ông X' -> 'với vợ chồng ông X cùng bà Y'
  text = text.replace(
    /với\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(?:và|cùng)\s+chồng(?:\s+là)?\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)(?:$|([,\.\n]))/i,
    (m, p1, p2, p3) => 'với vợ chồng ông ' + p2.trim().replace(/^(?:ông|bà)\s+/i, '') + ' cùng bà ' + p1.trim().replace(/^(?:ông|bà)\s+/i, '') + (p3 || '')
  );

  // Pattern 5: Bên B có 'với ông X cùng/và vợ là bà Y' -> 'với vợ chồng ông X cùng bà Y'
  text = text.replace(
    /với\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(?:và|cùng)\s+vợ(?:\s+là)?\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)(?:$|([,\.\n]))/i,
    (m, p1, p2, p3) => 'với vợ chồng ông ' + p1.trim().replace(/^(?:ông|bà)\s+/i, '') + ' cùng bà ' + p2.trim().replace(/^(?:ông|bà)\s+/i, '') + (p3 || '')
  );

  // Pattern 6: Bên B có 'với vợ chồng (ông X) (và/với/,/cùng) (bà Y)' -> 'với vợ chồng ông X cùng bà Y'
  text = text.replace(
    /với\s+vợ\s+chồng\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s*(?:,|và|với|cùng)\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)(?:$|([,\.\n]))/i,
    (m, p1, p2, p3) => 'với vợ chồng ông ' + p1.trim().replace(/^(?:ông|bà)\s+/i, '') + ' cùng bà ' + p2.trim().replace(/^(?:ông|bà)\s+/i, '') + (p3 || '')
  );

  // Standardize any leftover 'vợ chồng ông X và bà Y'
  text = text.replace(/vợ\s+chồng\s+ông\s+([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+và\s+bà\s+/gi, 'vợ chồng ông $1 cùng bà ');

  return text;
}

/**
 * Clean person name: strip prefixes, numbering, and trailing details
 */
function cleanPersonName(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let n = raw.trim().toUpperCase();
  // Strip numbering like "1. ", "2. ", "1/ ", "5) "
  n = n.replace(/^[\d\.\)\/\-\s]+/, '');
  // Strip common prefixes
  n = n.replace(/^(?:VỢ CHỒNG\s+)?(?:ÔNG|BÀ|ANH|CHỊ|CỤ)\s+/i, '');
  // Strip trailing metadata such as "SINH NGÀY...", "NĂM SINH...", "CCCD...", "CMND...", "NƠI CƯ TRÚ...", "ĐỊA CHỈ..."
  n = n.replace(/\s+(?:SINH NGÀY|NĂM SINH|CĂN CƯỚC|CCCD|CMND|HỘ CHIẾU|NƠI CƯ TRÚ|ĐỊA CHỈ|HỘ KHẨU|QUỐC TỊCH|DÂN TỘC)[\s\S]*$/i, '');
  // Strip trailing punctuation
  n = n.replace(/[,\.\:\;\-]+$/, '').trim();
  return n;
}

/**
 * Clean address: extracts ONLY the official administrative address.
 * Strips prefixes like "Nơi cư trú:", removes trailing "Nơi tạm trú...", "Nơi ở hiện tại...",
 * "Địa chỉ trên GCN...".
 * If the contract writes "(nay là ...)" or "(hiện nay là ...)", takes the new administrative unit inside!
 */
function cleanAddress(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let addr = raw.trim();

  // Strip prefixes like "Nơi cư trú:", "Địa chỉ thường trú:", "Nơi ĐKHKTT:", "Thường trú:"
  addr = addr.replace(/^(?:Nơi cư trú|Địa chỉ thường trú|Địa chỉ|Thường trú|Nơi ĐKHKTT|HKTT|Cư trú)\s*[:：\-\.]\s*/i, '');

  // Strip trailing notes: "Nơi tạm trú...", "Nơi ở hiện tại...", "Địa chỉ trên Giấy chứng nhận...", "Địa chỉ trên GCN..."
  addr = addr.replace(/\s*(?:Nơi tạm trú|Nơi ở hiện tại|Tạm trú|Hiện tại|Địa chỉ trên Giấy chứng nhận|Địa chỉ trên GCN|GCN QSDĐ)[\s\S]*$/i, '');

  // If address has '(nay là ...)' or '(hiện nay là ...)', extract the current updated address
  const nayLaMatch = addr.match(/\(\s*(?:nay\s+là|hiện\s+nay\s+là)\s*[:：]?\s*([^)]+)\)/i);
  if (nayLaMatch && nayLaMatch[1]) {
    addr = nayLaMatch[1].trim();
  }

  // Also remove any remaining parentheses enclosing "(nay là ...)" or other notes
  addr = addr.replace(/\(\s*(?:nay\s+là|hiện\s+nay\s+là)\s*[:：]?\s*([^)]+)\)/gi, '$1');

  // Strip trailing punctuation
  addr = addr.replace(/[,\.\;\:\-]+$/, '').trim();

  return addr;
}

/**
 * Ultra-resilient JSON parser for LLM outputs.
 * Repairs common malformations like missing commas between array elements/objects,
 * trailing commas, unescaped newlines, and truncated braces/brackets.
 * Guarantees a valid JS object is returned without throwing SyntaxError.
 */
function repairAndParseJson(raw: string): any {
  if (!raw || typeof raw !== 'string') return {};
  let clean = raw.trim();

  // Strip Markdown code blocks
  if (clean.startsWith('```')) {
    clean = clean.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '').trim();
  }

  // 1. First attempt: Standard direct parse
  try {
    const direct = JSON.parse(clean);
    if (direct && typeof direct === 'object') return direct;
  } catch (_) {
    // Continue to repair
  }

  // Extract outer boundaries
  const firstBrace = clean.indexOf('{');
  const lastBrace = clean.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    clean = clean.substring(firstBrace, lastBrace + 1);
  }

  // 2. Second attempt: Standard syntax repairs
  let repaired = clean;
  // Fix missing commas between array objects: '} \s* {' -> '}, {'
  repaired = repaired.replace(/\}\s*(?=\{)/g, '}, ');
  // Fix missing commas between consecutive lines where closing quote/brace/number is followed by quote/brace
  repaired = repaired.replace(/([0-9"truefalsenull\}])\s*\n\s*([\{"0-9])/gi, '$1,\n$2');
  // Remove trailing commas before } or ]
  repaired = repaired.replace(/,\s*([\}\]])/g, '$1');

  try {
    const parsedRepaired = JSON.parse(repaired);
    if (parsedRepaired && typeof parsedRepaired === 'object') return parsedRepaired;
  } catch (_) {
    // Continue
  }

  // 3. Third attempt: Repair truncated JSON by closing open quotes, brackets, and braces
  try {
    let fixed = repaired;
    const quoteCount = (fixed.match(/"/g) || []).length;
    if (quoteCount % 2 !== 0) {
      fixed += '"';
    }
    const openBrackets = (fixed.match(/\[/g) || []).length;
    const closeBrackets = (fixed.match(/\]/g) || []).length;
    for (let i = 0; i < openBrackets - closeBrackets; i++) {
      fixed += ']';
    }
    const openBraces = (fixed.match(/\{/g) || []).length;
    const closeBraces = (fixed.match(/\}/g) || []).length;
    for (let i = 0; i < openBraces - closeBraces; i++) {
      fixed += '}';
    }
    const parsedFixed = JSON.parse(fixed);
    if (parsedFixed && typeof parsedFixed === 'object') return parsedFixed;
  } catch (_) {
    // Continue
  }

  // 4. Safe fallback: Regex property extraction (never throws SyntaxError)
  console.warn('[repairAndParseJson] Using regex fallback parser for output:', raw.slice(0, 300));
  const fallback: Record<string, any> = {};

  const nameMatch = raw.match(/"name"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
  if (nameMatch) fallback.name = nameMatch[1];

  const cccdMatch = raw.match(/"cccd"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
  if (cccdMatch) fallback.cccd = cccdMatch[1];

  const addrMatch = raw.match(/"(?:raw_address|address)"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
  if (addrMatch) fallback.raw_address = addrMatch[1];

  const descMatch = raw.match(/"contract_type_desc"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
  if (descMatch) fallback.contract_type_desc = descMatch[1];

  const isCoMatch = raw.match(/"isCompany"\s*:\s*(true|false)/i);
  if (isCoMatch) fallback.isCompany = isCoMatch[1].toLowerCase() === 'true';

  const coNameMatch = raw.match(/"companyName"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
  if (coNameMatch) fallback.companyName = coNameMatch[1];

  const coTaxMatch = raw.match(/"companyTaxCode"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
  if (coTaxMatch) fallback.companyTaxCode = coTaxMatch[1];

  const coAddrMatch = raw.match(/"companyAddress"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
  if (coAddrMatch) fallback.companyAddress = coAddrMatch[1];

  // Extract candidate parties
  const candidateParties: Array<{ name: string; cccd?: string; address?: string; role?: string }> = [];
  const candidateRegex = /\{\s*"name"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"(?:[^}]*?"cccd"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)")?(?:[^}]*?"address"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)")?(?:[^}]*?"role"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)")?[^}]*\}/g;
  let cm;
  while ((cm = candidateRegex.exec(raw)) !== null) {
    if (cm[1]) {
      candidateParties.push({
        name: cm[1],
        cccd: cm[2] || '',
        address: cm[3] || '',
        role: cm[4] || '',
      });
    }
  }
  if (candidateParties.length > 0) {
    fallback.candidateParties = candidateParties;
  }

  return fallback;
}

    const buyerGuidance = buyerNameHint && buyerNameHint.trim()
      ? `Người dùng chỉ định người mua là: "${buyerNameHint.trim()}". BẮT BUỘC tìm ĐÚNG người này trong văn bản, lấy đúng họ tên in hoa "name", đúng 12 số "cccd", đúng địa chỉ thường trú "raw_address".`
      : `QUY TẮC: CHỈ LẤY THÔNG TIN CỦA ĐÚNG 1 CÁ NHÂN DUY NHẤT để xuất hóa đơn (ưu tiên người thuộc Bên mua/nhận chuyển nhượng/Bên B). KHÔNG ghép tên vợ chồng hay nhiều người vào trường "name", "cccd", "raw_address".`;

    const systemInstruction = `Bạn là chuyên gia thẩm định hồ sơ công chứng Việt Nam. Đọc ảnh hợp đồng công chứng hoặc CCCD và trích xuất JSON:
${buyerGuidance}

QUY TẮC NHẬN DIỆN:
1. Nếu là Công ty/Tổ chức/Ngân hàng: "isCompany": true, "companyName": tên IN HOA, "companyTaxCode": MST nếu có, "companyAddress": địa chỉ trụ sở, "name": tên công ty.
2. Nếu là Cá nhân: "isCompany": false.
   - "name": CHỈ LẤY ĐÚNG HỌ TÊN CÁ NHÂN VIẾT IN HOA (ví dụ: "TỐNG ANH THƯ" hoặc "VŨ VĂN HIỆU"). BỎ TOÀN BỘ chữ "Ông", "Bà", số thứ tự ("1.", "2."), ngày sinh, số CCCD.
   - "cccd": đúng 12 số CCCD.
   - "raw_address": CHỈ LẤY ĐỊA CHỈ HÀNH CHÍNH GỌN GÀNG ĐỂ XUẤT HÓA ĐƠN.
     * NẾU CÓ CHỮ "(nay là ...)" THÌ CHỈ LẤY ĐỊA CHỈ MỚI TRONG NGOẶC (ví dụ: "Ấp Xóm Gốc, xã Long An... (nay là Tổ 14, ấp Xóm Gốc, phường Long Thành, thành phố Đồng Nai)" -> CHỈ LẤY "Tổ 14, ấp Xóm Gốc, phường Long Thành, thành phố Đồng Nai").
     * TUYỆT ĐỐI KHÔNG LẤY các đoạn: "Nơi tạm trú/ Nơi ở hiện tại...", "Địa chỉ trên GCN QSDĐ...", "Nơi cư trú:", "Căn cước số:...". Không lấy dài dòng!
3. "contract_type_desc": Phí công chứng [Tên Hợp đồng] giữa [Tất cả người Bên A] với [Tất cả người Bên B].
   - BẮT BUỘC KHI CÓ CHỮ VỢ CHỒNG THỂ HIỆN CHÍNH XÁC THEO MẪU: "... giữa vợ chồng ông [Tên chồng] cùng bà [Tên vợ] với ..." (hoặc "... với vợ chồng ông [Tên chồng] cùng bà [Tên vợ]").
   - BẮT BUỘC LIỆT KÊ ĐẦY ĐỦ TẤT CẢ THÀNH VIÊN KỂ CẢ BÊN CÓ 3, 4, 5... NGƯỜI.
4. "candidateParties": Danh sách tất cả các cá nhân tham gia hợp đồng để người dùng chọn người xuất hóa đơn.
   - Mỗi người gồm:
     * "name": Họ tên IN HOA ngắn gọn (chỉ gồm họ tên, bỏ chữ Ông/Bà, bỏ ngày sinh, bỏ số thứ tự)
     * "cccd": Đúng 12 số CCCD
     * "address": Địa chỉ hành chính gọn gàng (ưu tiên địa chỉ mới "nay là", bỏ nơi tạm trú, bỏ nơi ở hiện tại)
     * "role": "Bên nhận chuyển nhượng" / "Bên mua" / "Bên B" hoặc "Bên chuyển nhượng" / "Bên A"`;

    const promptText = `Hãy phân tích hình ảnh hồ sơ công chứng hoặc CCCD này và trích xuất thông tin khách hàng/công ty cùng mô tả hóa đơn chính xác theo quy định. BẮT BUỘC trích xuất danh sách candidateParties với tên ngắn gọn và địa chỉ hành chính súc tích (nếu có "(nay là...)" thì chỉ lấy phần trong ngoặc, không lấy nơi tạm trú/nơi ở hiện tại). ĐẢM BẢO trả về JSON chuẩn RFC 8259 có dấu phẩy ',' đầy đủ ngăn cách giữa các đối tượng trong mảng candidateParties.`;

    const imagePart = {
      inlineData: {
        mimeType: finalMimeType,
        data: finalBase64,
      },
    };

    const candidateModels = [
      'gemini-3.1-flash-lite',
      'gemini-flash-latest',
      'gemini-3.8-flash',
    ];

    let lastError: any = null;
    let response: any = null;

    for (const modelName of candidateModels) {
      const isLite = modelName.includes('lite');
      const is38 = modelName.includes('3.8');

      const config: any = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isCompany: {
              type: Type.BOOLEAN,
              description: 'True nếu là Công ty/Ngân hàng/Tổ chức, False nếu là cá nhân',
            },
            companyName: {
              type: Type.STRING,
              description: 'Tên Công ty / Ngân hàng / Tổ chức viết IN HOA',
            },
            companyTaxCode: {
              type: Type.STRING,
              description: 'Mã số thuế của công ty/ngân hàng nếu có',
            },
            companyAddress: {
              type: Type.STRING,
              description: 'Địa chỉ trụ sở công ty/ngân hàng nếu có',
            },
            buyerPersonName: {
              type: Type.STRING,
              description: 'Họ tên người mua hàng hoặc người đại diện liên hệ',
            },
            name: {
              type: Type.STRING,
              description: 'Tên khách hàng hoặc tên công ty viết IN HOA',
            },
            cccd: {
              type: Type.STRING,
              description: 'Số CCCD (12 số) hoặc Mã số thuế',
            },
            raw_address: {
              type: Type.STRING,
              description: 'Địa chỉ thường trú hoặc địa chỉ trụ sở',
            },
            contract_type_desc: {
              type: Type.STRING,
              description: 'Phí công chứng [Tên Hợp đồng] giữa [Tất cả thành viên Bên A] với [Tất cả thành viên Bên B]. BẮT BUỘC LIỆT KÊ ĐẦY ĐỦ TẤT CẢ THÀNH VIÊN KỂ CẢ BÊN CÓ 3, 4, 5... NGƯỜI, KHÔNG ĐƯỢC CHỈ LẤY 1 NGƯỜI ĐẦU TIÊN VÀ KHÔNG ĐƯỢC BỎ SÓT AI.',
            },
            candidateParties: {
              type: Type.ARRAY,
              description: 'BẮT BUỘC: Danh sách tất cả các cá nhân tham gia hợp đồng (tất cả thành viên Bên B / Bên nhận chuyển nhượng: người 1, 2, 3, 4, 5... và Bên A) để người dùng chọn xuất hóa đơn.',
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING, description: 'Họ tên viết IN HOA' },
                  cccd: { type: Type.STRING, description: 'Số CCCD 12 số' },
                  address: { type: Type.STRING, description: 'Địa chỉ thường trú' },
                  role: { type: Type.STRING, description: 'Vai trò: Bên nhận chuyển nhượng / Bên B / Bên chuyển nhượng / Bên A' },
                },
                required: ['name'],
              },
            },
          },
          required: ['contract_type_desc', 'candidateParties'],
        },
      };

      if (isLite) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
      } else if (is38) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      const modelStartTime = Date.now();
      try {
        console.log(`[Fast-OCR] Trying model: ${modelName}...`);
        response = await ai.models.generateContent({
          model: modelName,
          contents: {
            parts: [imagePart, { text: promptText }],
          },
          config,
        });

        if (response && response.text) {
          console.log(`[Fast-OCR] Success with model: ${modelName} in ${Date.now() - modelStartTime}ms`);
          break;
        }
      } catch (err: any) {
        lastError = err;
        console.warn(`[Fast-OCR] Model ${modelName} error in ${Date.now() - modelStartTime}ms:`, err?.message || err);
        // Instant failover to the next candidate model without artificial sleep delay
        continue;
      }
    }

    if (!response || !response.text) {
      const errMsg = lastError?.message || '';
      if (errMsg.includes('503') || errMsg.includes('high demand') || errMsg.includes('UNAVAILABLE')) {
        throw new Error('Máy chủ Gemini đang quá tải tạm thời (503). Hệ thống đã tự động thử lại nhưng chưa được. Vui lòng bấm [Thử lại] sau vài giây hoặc kiểm tra lại API Key.');
      }
      throw lastError || new Error('Không thể kết nối đến AI Gemini.');
    }

    let parsedData = repairAndParseJson(response.text || '{}');

    if (Array.isArray(parsedData)) {
      parsedData = parsedData[0] || {};
    }
    if (parsedData.data && typeof parsedData.data === 'object' && !Array.isArray(parsedData.data)) {
      parsedData = parsedData.data;
    }

    // Clean and validate: Name to uppercase and strictly 1 person
    if (parsedData.name) {
      let n = parsedData.name.trim().toUpperCase();
      if (!parsedData.isCompany) {
        // Strip common prefixes like "VỢ CHỒNG ÔNG ", "ÔNG ", "BÀ "
        n = n.replace(/^(?:VỢ CHỒNG\s+)?(?:ÔNG|BÀ)\s+/i, '').trim();
        // If multiple names joined with " VÀ ", " CÙNG ", " VỚI ", keep only 1 person
        if (n.includes(' VÀ ') || n.includes(' CÙNG ') || n.includes(' VỚI ')) {
          const parts = n.split(/\s+(?:VÀ|CÙNG|VỚI)\s+/i);
          if (buyerNameHint && buyerNameHint.trim()) {
            const h = buyerNameHint.trim().toUpperCase();
            const matched = parts.find((p: string) => p.includes(h) || h.includes(p));
            n = (matched || parts[0]).replace(/^(?:ÔNG|BÀ)\s+/i, '').trim();
          } else {
            n = parts[0].replace(/^(?:ÔNG|BÀ)\s+/i, '').trim();
          }
        }
      }
      parsedData.name = cleanPersonName(n);
    }

    if (parsedData.raw_address) {
      parsedData.raw_address = cleanAddress(parsedData.raw_address);
    }

    if (parsedData.companyName) {
      parsedData.companyName = parsedData.companyName.trim().toUpperCase();
    }
    if (parsedData.buyerPersonName) {
      parsedData.buyerPersonName = cleanPersonName(parsedData.buyerPersonName);
    }
    if (parsedData.companyTaxCode) {
      parsedData.companyTaxCode = parsedData.companyTaxCode.trim();
    }

    // Strictly ensure CCCD contains only the single 12-digit number of this 1 person
    if (parsedData.cccd) {
      const cccdRaw = String(parsedData.cccd).trim();
      const twelveMatch = cccdRaw.match(/\b\d{12}\b/);
      if (twelveMatch) {
        parsedData.cccd = twelveMatch[0];
      } else {
        const digits = cccdRaw.replace(/\D/g, '');
        if (digits.length >= 12) {
          parsedData.cccd = digits.slice(0, 12);
        } else if (digits.length > 0) {
          parsedData.cccd = digits;
        }
      }
    }

    // Clean and validate candidateParties
    if (!parsedData.candidateParties || !Array.isArray(parsedData.candidateParties)) {
      parsedData.candidateParties = [];
    }

    parsedData.candidateParties = parsedData.candidateParties
      .filter((p: any) => p && typeof p === 'object' && p.name && typeof p.name === 'string')
      .map((p: any) => {
        let cleanName = cleanPersonName(p.name);
        let cleanCccd = '';
        if (p.cccd) {
          const match = String(p.cccd).match(/\b\d{12}\b/);
          if (match) cleanCccd = match[0];
          else cleanCccd = String(p.cccd).replace(/\D/g, '').slice(0, 12);
        }
        let cleanAddr = cleanAddress(p.address || p.raw_address || '');
        return {
          name: cleanName,
          cccd: cleanCccd,
          address: cleanAddr,
          role: p.role || 'Bên B / Bên nhận',
        };
      });

    // If candidateParties is empty but we have a personal name, create the 1st candidate
    if (parsedData.candidateParties.length === 0 && parsedData.name && !parsedData.isCompany) {
      parsedData.candidateParties.push({
        name: parsedData.name,
        cccd: parsedData.cccd || '',
        address: parsedData.raw_address || '',
        role: 'Bên mua / Người đứng tên',
      });
    }

    // If buyerNameHint was provided, match and prioritize that candidate
    if (buyerNameHint && buyerNameHint.trim() && parsedData.candidateParties.length > 0) {
      const hintUpper = buyerNameHint.trim().toUpperCase();
      const matched = parsedData.candidateParties.find(
        (c: any) => c.name.includes(hintUpper) || hintUpper.includes(c.name)
      );
      if (matched) {
        parsedData.name = matched.name;
        if (matched.cccd) parsedData.cccd = matched.cccd;
        if (matched.address) parsedData.raw_address = matched.address;
      }
    }

    // Standardize contract_type_desc to enforce: "... giữa vợ chồng ông [X] cùng bà [Y] với ..."
    if (parsedData.contract_type_desc) {
      parsedData.contract_type_desc = standardizeContractDesc(parsedData.contract_type_desc);
    }

    return res.json({
      success: true,
      data: parsedData,
    });
  } catch (error: any) {
    console.error('Error in /api/extract-dossier:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Không thể trích xuất dữ liệu từ hình ảnh.',
    });
  }
});

/**
 * Core handler to convert address using TinhThanhPho.com API (https://tinhthanhpho.com/api-docs)
 * with robust fallback to smart Vietnamese administrative restructuring engine.
 */
async function processAddressConversion(address: string, apiKey?: string, customApiUrl?: string) {
  const trimmedAddress = address.trim();
  const endpoint = customApiUrl?.trim() || 'https://tinhthanhpho.com/api/v1/convert/address';
  const effectiveKey = apiKey?.trim() || process.env.TINHTHANHPHO_API_KEY?.trim();

  let apiErrorDetails: string | null = null;
  let apiData: any = null;

  // 1. Attempt call to TinhThanhPho.com API
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };

    if (effectiveKey) {
      headers['Authorization'] = effectiveKey.startsWith('Bearer ')
        ? effectiveKey
        : `Bearer ${effectiveKey}`;
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        text: trimmedAddress,
        address: trimmedAddress,
      }),
      signal: AbortSignal.timeout(6000), // 6s timeout
    });

    apiData = await response.json().catch(() => null);

    if (response.ok && apiData) {
      // Extract converted new address from TinhThanhPho API response structure
      const converted =
        apiData.new?.full_address ||
        apiData.data?.new?.full_address ||
        apiData.new_address ||
        apiData.converted_address ||
        apiData.full_address ||
        apiData.result?.full_address ||
        apiData.result?.new_address ||
        apiData.candidates?.[0]?.full_address ||
        apiData.candidates?.[0]?.new?.full_address ||
        (apiData.new?.ward_name && apiData.new?.province_name
          ? `${apiData.new.ward_name}, ${apiData.new.province_name}`
          : null);

      if (converted && typeof converted === 'string') {
        return {
          success: true,
          source: 'tinhthanhpho_api',
          original: trimmedAddress,
          converted: converted.replace(/^[,\s]+|[,\s]+$/g, ''),
          confidence: apiData.confidence || 'exact',
          reason: apiData.reason || null,
          note: 'Chuyển đổi thành công qua API TinhThanhPho.com',
          raw: apiData,
        };
      }
    } else {
      apiErrorDetails =
        apiData?.message ||
        apiData?.error ||
        apiData?.reason ||
        `HTTP ${response.status}: ${response.statusText}`;
      console.warn('TinhThanhPho.com API returned non-OK status:', response.status, apiErrorDetails);
    }
  } catch (apiErr: any) {
    apiErrorDetails = apiErr?.message || 'Không thể kết nối đến tinhthanhpho.com';
    console.warn('TinhThanhPho.com direct fetch encountered error:', apiErrorDetails);
  }

  // 2. Comprehensive Vietnamese administrative merger normalization engine
  // Handles administrative restructuring (Long Thành -> Đồng Nai, Thủ Đức -> TP HCM, Hà Tây -> Hà Nội, sáp nhập đơn vị hành chính)
  let standardized = trimmedAddress;

  // Rule 1: Long Thành, Đồng Nai -> Thành phố Đồng Nai
  if (/Huyện\s+Long\s+Thành.*Tỉnh\s+Đồng\s+Nai/i.test(standardized)) {
    standardized = standardized.replace(/Huyện\s+Long\s+Thành,\s*Tỉnh\s+Đồng\s+Nai/i, 'Thành phố Đồng Nai');
  }

  // Rule 2: TP. Thủ Đức (Quận 2, Quận 9, Quận Thủ Đức -> Thành phố Thủ Đức, TP. Hồ Chí Minh)
  if (/Quận\s+(2|9|Thủ\s+Đức),\s*(TP\.?|Thành\s+phố)?\s*Hồ\s+Chí\s+Minh/i.test(standardized)) {
    standardized = standardized.replace(/Quận\s+(2|9|Thủ\s+Đức),\s*(TP\.?|Thành\s+phố)?\s*Hồ\s+Chí\s+Minh/i, 'Thành phố Thủ Đức, Thành phố Hồ Chí Minh');
  }

  // Rule 3: Hà Tây -> Thành phố Hà Nội
  if (/Tỉnh\s+Hà\s+Tây/i.test(standardized)) {
    standardized = standardized.replace(/Tỉnh\s+Hà\s+Tây/i, 'Thành phố Hà Nội');
  }

  // Rule 4: Clean up repeated commas & whitespace
  standardized = standardized
    .replace(/\s+/g, ' ')
    .replace(/,\s*,/g, ',')
    .trim();

  return {
    success: true,
    source: 'merger_engine_fallback',
    original: trimmedAddress,
    converted: standardized,
    apiNotice: apiErrorDetails
      ? `(TinhThanhPho API: ${apiErrorDetails} - đã dùng bộ quy tắc nội bộ)`
      : 'Chuẩn hóa theo quy tắc sáp nhập hành chính mới',
    note: 'Chuẩn hóa theo dữ liệu sáp nhập đơn vị hành chính mới',
    raw: apiData,
  };
}

/**
 * TinhThanhPho.com API Endpoint
 * https://tinhthanhpho.com/api-docs
 */
app.post('/api/tinhthanhpho-convert', async (req, res) => {
  try {
    const { address, apiKey, apiUrl } = req.body;
    if (!address || typeof address !== 'string' || !address.trim()) {
      return res.status(400).json({ error: 'Thiếu địa chỉ cần chuyển đổi.' });
    }

    const result = await processAddressConversion(address, apiKey, apiUrl);
    return res.json(result);
  } catch (error: any) {
    console.error('Error in /api/tinhthanhpho-convert:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Lỗi khi xử lý chuyển đổi địa chỉ.',
    });
  }
});

/**
 * Test TinhThanhPho API Key endpoint
 */
app.post('/api/test-tinhthanhpho', async (req, res) => {
  try {
    const { apiKey, apiUrl, testAddress = 'Xã Phước Thái, Huyện Long Thành, Tỉnh Đồng Nai' } = req.body;
    const result = await processAddressConversion(testAddress, apiKey, apiUrl);
    return res.json({
      success: true,
      result,
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Lỗi kiểm tra API TinhThanhPho.',
    });
  }
});

/**
 * Backward compatibility endpoint for /api/geovina-parse
 */
app.post('/api/geovina-parse', async (req, res) => {
  try {
    const { address, apiKey, apiUrl } = req.body;
    if (!address || typeof address !== 'string' || !address.trim()) {
      return res.status(400).json({ error: 'Thiếu địa chỉ cần chuẩn hóa.' });
    }
    const result = await processAddressConversion(address, apiKey, apiUrl);
    return res.json(result);
  } catch (error: any) {
    console.error('Error in /api/geovina-parse:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Lỗi khi xử lý chuẩn hóa địa chỉ.',
    });
  }
});

// Explicit 404 for all unhandled /api/* routes (MUST be before Vite middlewares)
app.all('/api/*', (_req, res) => {
  res.status(404).json({ success: false, error: 'API endpoint không tồn tại.' });
});

// Global API error handler (ensures JSON response on large payload or body parsing errors)
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (req.path.startsWith('/api/')) {
    console.error('API error handler caught:', err);
    const status = err.status || err.statusCode || 500;
    return res.status(status).json({
      success: false,
      error: err.type === 'entity.too.large'
        ? 'Dung lượng ảnh quá lớn (vượt quá 50MB). Vui lòng chọn ảnh dung lượng nhỏ hơn.'
        : (err.message || 'Lỗi xử lý yêu cầu máy chủ.'),
    });
  }
  next(err);
});

// Setup Vite middlewares in development or static serve in production
async function startServer() {
  try {
    const isProd = process.env.NODE_ENV === 'production';
    const distPath = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.resolve(distPath, 'index.html');
    const hasDist = fs.existsSync(indexHtmlPath);

    if (isProd && hasDist) {
      console.log(`Serving pre-built production assets from ${distPath}`);
      // Serve static assets with caching
      app.use(express.static(distPath, {
        maxAge: '1d',
        index: false,
      }));

      // Don't serve index.html for missing static assets
      app.get('/assets/*', (_req, res) => {
        res.status(404).send('Asset not found');
      });

      // SPA fallback for all HTML routes
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(indexHtmlPath);
      });
    } else {
      console.log('Mounting dynamic Vite dev server middlewares...');
      const { createServer } = await import('vite');
      const vite = await createServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }

    // AI Studio dev environment & Cloud Run app-container both target port 3000
    const server = app.listen(PORT, '0.0.0.0', () => {
      console.log(`Application server running cleanly on http://0.0.0.0:${PORT}`);
    });

    server.on('error', (err: any) => {
      console.error(`Listen error on port ${PORT}:`, err);
    });

    // Graceful shutdown handling for container lifecycle
    process.on('SIGTERM', () => {
      console.log('SIGTERM received: closing HTTP server');
      server.close(() => {
        console.log('HTTP server closed cleanly');
        process.exit(0);
      });
    });

    process.on('SIGINT', () => {
      console.log('SIGINT received: closing HTTP server');
      server.close(() => {
        process.exit(0);
      });
    });
  } catch (err) {
    console.error('Fatal error during startServer:', err);
    process.exit(1);
  }
}

startServer();
