# PHASE Cep

Kişisel asistan PHASE'in telefonda, **internetsiz** çalışan sürümü. Hazır açık model **Qwen 3.5 0,8B** (telefonda varsayılan) ya da **2B** (Apache-2.0),
[WebLLM](https://github.com/mlc-ai/web-llm) 0.2.89 (Apache-2.0) ile telefonun ekran kartında (WebGPU) çalışır.

- Sohbetler, hafıza kayıtları ve puanlar (👍/👎/Düzelt) **yalnızca cihazın tarayıcı deposunda** tutulur. Hiçbir
  sunucuya gönderilmez; bu depoda kişisel veri yoktur.
- Ağ yalnız ilk kurulumda kullanılır: sayfa kodu (GitHub Pages), WebLLM kitaplığı (jsDelivr, sabit sürüm) ve model
  dosyaları (Hugging Face `mlc-ai/Qwen3.5-0.8B-q4f16_1-MLC` / `Qwen3.5-2B-q4f16_1-MLC`, `raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs`).
  Sayfanın güvenlik politikası (CSP) başka adrese bağlanmayı engeller.
- Gereksinim: iPhone'da iOS 26+ Safari. "Ana Ekrana Ekle" ile uygulama gibi açılır ve veriler daha kalıcı olur.
- Menü → Dışa aktar: sohbetler, puanlar ve hafıza tek bir `.json` dosyasına yazılır. Bu dosya bilgisayardaki PHASE'e
  aktarılır.
