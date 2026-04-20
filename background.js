// [Avalon Harvester] Background script loaded - Enterprise Edition
console.log("[Avalon Harvester] Enterprise Background script loaded");

// Inisialisasi Worker ID permanen untuk profil Chrome ini
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(["worker_id"], (result) => {
    if (!result.worker_id) {
      const newWorkerId =
        "avalon-node-" + Math.random().toString(36).substr(2, 6);
      chrome.storage.local.set({ worker_id: newWorkerId });
      console.log("[Avalon Harvester] New Worker ID generated:", newWorkerId);
    }
  });
});

// Test Appwrite connection
fetch(
  "https://sgp.cloud.appwrite.io/v1/databases/69e18566002088e8422a/collections/task_queue/documents",
  {
    method: "GET", // Ubah ke GET untuk test agar tidak membuat data sampah
    headers: {
      "Content-Type": "application/json",
      "X-Appwrite-Project": "69e184c6001f005706fd",
      "X-Appwrite-Key":
        "standard_780d6e3c133b8cd1d7c20363f3d47eb1f97263ab7813774d16cc40e6a978b84be66e82212f6815eabbd8104da8299520444f8998dcb324597cd30694245ef1d7d280ec0ec3ea98003b9272333251ae1aaceaf2f4c014d61710506319c469c5591618b688727b933e524312cfbee42909a516316c9662e21d0ea46726d34cb7c7",
    },
  },
).then((res) =>
  console.log(
    "[Avalon Harvester] Appwrite test connection:",
    res.ok ? "SUCCESS" : "FAILED",
  ),
);

const AntiDetection = {
  _cachedHeaders: null,
  getRandomHeaders: () => {
    if (AntiDetection._cachedHeaders) return AntiDetection._cachedHeaders;
    const userAgents = [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    ];
    AntiDetection._cachedHeaders = {
      "User-Agent": userAgents[Math.floor(Math.random() * userAgents.length)],
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
      "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
      "Accept-Encoding": "gzip, deflate, br",
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
    };
    return AntiDetection._cachedHeaders;
  },
  applyStickyHeadersRule: async function () {
    const headers = AntiDetection.getRandomHeaders();
    const requestHeaders = Object.entries(headers).map(([key, val]) => ({
      header: key,
      operation: "set",
      value: val,
    }));

    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [999],
      addRules: [
        {
          id: 999,
          priority: 1,
          action: { type: "modifyHeaders", requestHeaders: requestHeaders },
          condition: {
            urlFilter: "*://*.shopee.*/*",
            resourceTypes: ["main_frame", "xmlhttprequest"],
          },
        },
      ],
    });
  },
};

AntiDetection.applyStickyHeadersRule();

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "START_SWEEP") {
    // Generate Batch ID baru setiap kali mulai sweep
    const newBatchId = "batch_" + Date.now();
    chrome.storage.local.set({
      isAutoSweep: true,
      keyword: message.keyword,
      batch_id: newBatchId,
    });

    const url =
      "https://shopee.co.id/search?keyword=" +
      encodeURIComponent(message.keyword);
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) chrome.tabs.update(tabs[0].id, { url });
      else chrome.tabs.create({ url });
    });
  } else if (message.action === "STOP_SWEEP") {
    chrome.storage.local.set({ isAutoSweep: false });
  } else if (message.action === "STORE_HARVESTED_LINKS") {
    const urls = message.urls;
    const keyword = message.keyword || "unknown";

    // Tarik Worker ID dan Batch ID dari storage sebelum menembak
    chrome.storage.local.get(["worker_id", "batch_id"], (storageData) => {
      const workerId = storageData.worker_id || "avalon-node-fallback";
      const batchId = storageData.batch_id || "batch_unknown";
      const batchSize = 10;
      let savedCount = 0;

      const uploadBatch = async (batch) => {
        const promises = batch.map((urlString) => {
          const match = urlString.match(/product\/(\d+)\/(\d+)/);
          const productId = match ? `p_${match[1]}_${match[2]}` : null;

          if (!productId) return Promise.resolve({ status: "invalid_url" });

          const requestData = {
            documentId: productId, // 1. Gunakan ID Produk sebagai ID Dokumen asli
            data: {
              product_id: productId,
              url: urlString,
              keyword: keyword,
              region: "id",
              status: "pending",
              priority: 0,
              retry_count: 0,
              batch_id: batchId,
              worker_id: workerId,
            },
          };

          return fetch(
            "https://sgp.cloud.appwrite.io/v1/databases/69e18566002088e8422a/collections/task_queue/documents",
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Appwrite-Project": "69e184c6001f005706fd",
                "X-Appwrite-Key":
                  "standard_780d6e3c133b8cd1d7c20363f3d47eb1f97263ab7813774d16cc40e6a978b84be66e82212f6815eabbd8104da8299520444f8998dcb324597cd30694245ef1d7d280ec0ec3ea98003b9272333251ae1aaceaf2f4c014d61710506319c469c5591618b688727b933e524312cfbee42909a516316c9662e21d0ea46726d34cb7c7",
              },
              body: JSON.stringify(requestData),
            },
          )
            .then(async (res) => {
              if (!res.ok) {
                if (res.status === 409) {
                  // 2. Jika Duplikat (409), lakukan teknik "Touch" via PATCH!
                  console.log(
                    `[Avalon Harvester] Menyentuh ulang (Re-index) duplikat: ${productId}`,
                  );
                  return fetch(
                    `https://sgp.cloud.appwrite.io/v1/databases/69e18566002088e8422a/collections/task_queue/documents/${productId}`,
                    {
                      method: "PATCH",
                      headers: {
                        "Content-Type": "application/json",
                        "X-Appwrite-Project": "69e184c6001f005706fd",
                        "X-Appwrite-Key":
                          "standard_780d6e3c133b8cd1d7c20363f3d47eb1f97263ab7813774d16cc40e6a978b84be66e82212f6815eabbd8104da8299520444f8998dcb324597cd30694245ef1d7d280ec0ec3ea98003b9272333251ae1aaceaf2f4c014d61710506319c469c5591618b688727b933e524312cfbee42909a516316c9662e21d0ea46726d34cb7c7",
                      },
                      body: JSON.stringify({
                        data: {
                          // Kita timpa batch_id dengan yang terbaru.
                          // Ini otomatis memicu perubahan pada $updatedAt di Appwrite
                          batch_id: batchId,
                        },
                      }),
                    },
                  ).then(() => ({ status: "reindexed" }));
                }
                const text = await res.text();
                throw new Error(`HTTP ${res.status}: ${text}`);
              }
              return res.json();
            })
            .catch((e) => {
              console.error(
                "[Avalon Harvester] Error mengunggah:",
                urlString,
                e.message,
              );
            });
        });

        await Promise.all(promises);
        savedCount += batch.length;
      };

      const processBatches = async () => {
        for (let i = 0; i < urls.length; i += batchSize) {
          const batch = urls.slice(i, i + batchSize);
          await uploadBatch(batch);
        }
        console.log(
          `[Avalon Harvester] Misi Selesai. Eksekusi URL: ${savedCount}`,
        );
        sendResponse({ status: "success", total_saved: savedCount });
      };

      processBatches();
    });

    return true; // Menandakan bahwa sendResponse akan dipanggil secara asynchronous
  }
});
