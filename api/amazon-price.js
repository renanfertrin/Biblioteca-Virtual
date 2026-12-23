module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  const apiKey = process.env.CAPY_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'A integração ainda não está configurada. Adicione CAPY_API_KEY nas variáveis de ambiente do projeto de teste.'
    });
  }

  const productUrl = req.body?.url;
  let parsedUrl;
  try {
    parsedUrl = new URL(productUrl);
  } catch {
    return res.status(400).json({ error: 'Link inválido.' });
  }

  if (
    parsedUrl.protocol !== 'https:' ||
    !/(^|\.)amazon\.com\.br$/i.test(parsedUrl.hostname) ||
    !/\/(?:dp|gp\/product)\/[A-Z0-9]{10}/i.test(parsedUrl.pathname)
  ) {
    return res.status(400).json({ error: 'Informe um link de produto da Amazon Brasil com ASIN.' });
  }

  try {
    const upstream = await fetch('https://api.capyapi.com.br/v1/extract', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        endpoint: 'amazon.com.br/pdp',
        url: parsedUrl.toString()
      })
    });

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return res.status(upstream.status >= 500 ? 502 : upstream.status).json({
        error: payload.error?.message || payload.message || 'O serviço de consulta não conseguiu obter o preço.'
      });
    }

    if (payload.not_found || !payload.data) {
      return res.status(404).json({ error: 'Produto ou preço não encontrado para esse link.' });
    }

    return res.status(200).json({
      data: payload.data,
      meta: payload.meta || {},
      cached: Boolean(payload.cached),
      creditsCharged: payload.credits_charged ?? null
    });
  } catch (error) {
    console.error('Falha na consulta Amazon:', error);
    return res.status(502).json({ error: 'Não foi possível acessar o serviço de consulta agora.' });
  }
}
