const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { URL } = require('url');

// ============ 配置 ============
const DEFAULT_OUTPUT_DIR = './downloads';
const DEFAULT_MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;
const CONCURRENT_LIMIT = 5;

// ============ 工具函数 ============

/**
 * 从URL或文件名中提取时间戳
 * 支持格式: 20240329_143022, 2024-03-29_14-30-22, 20240329143022 等
 */
function extractTimestamp(urlStr) {
  const filename = path.basename(new URL(urlStr).pathname);

  // 模式1: IMG_20240329_143022 或 20240329_143022
  let match = filename.match(/(\d{4})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[\-_]?(\d{2})(\d{2})(\d{2})/);
  if (match) {
    return `${match[1]}${match[2]}${match[3]}_${match[4]}${match[5]}${match[6]}`;
  }

  // 模式2: 2024-03-29_14-30-22 或 2024-03-29-14-30-22
  match = filename.match(/(\d{4})[\-](0[1-9]|1[0-2])[\-](0[1-9]|[12]\d|3[01])[\-_](\d{2})[\-:](\d{2})[\-:](\d{2})/);
  if (match) {
    return `${match[1]}${match[2]}${match[3]}_${match[4]}${match[5]}${match[6]}`;
  }

  // 模式3: 纯数字时间戳 14位 20240329143022
  match = filename.match(/(\d{4})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(\d{2})(\d{2})(\d{2})/);
  if (match) {
    return `${match[1]}${match[2]}${match[3]}_${match[4]}${match[5]}${match[6]}`;
  }

  return null;
}

/**
 * 生成当前时间的时间戳字符串（含毫秒，避免并发重名）
 */
function generateTimestamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}_${now.getMilliseconds()}`;
}

/**
 * 从URL中获取文件扩展名
 */
function getExtension(urlStr) {
  try {
    const pathname = new URL(urlStr).pathname;
    const ext = path.extname(pathname).toLowerCase();
    if (['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.svg', '.tiff', '.ico'].includes(ext)) {
      return ext;
    }
  } catch {}
  return '.jpg'; // 默认扩展名
}

/**
 * 从Content-Type推断扩展名
 */
function extFromContentType(contentType) {
  if (!contentType) return null;
  const map = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/bmp': '.bmp',
    'image/svg+xml': '.svg',
    'image/tiff': '.tiff',
    'image/x-icon': '.ico',
  };
  return map[contentType.split(';')[0].trim()] || null;
}

/**
 * 读取txt文件中的URL列表（每行一个URL）
 */
function readUrlList(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
}

/**
 * 延迟指定毫秒
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 下载单个文件（返回Promise）
 */
function downloadFile(urlStr, outputPath) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(urlStr);
    const client = parsedUrl.protocol === 'https:' ? https : http;

    const request = client.get(urlStr, (res) => {
      // 处理重定向
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        downloadFile(res.headers.location, outputPath).then(resolve).catch(reject);
        return;
      }

      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }

      const fileStream = fs.createWriteStream(outputPath);
      res.pipe(fileStream);

      fileStream.on('finish', () => {
        fileStream.close();
        resolve(res.headers);
      });

      fileStream.on('error', (err) => {
        fs.unlink(outputPath, () => {});
        reject(err);
      });
    });

    request.on('error', reject);
    request.setTimeout(30000, () => {
      request.destroy();
      reject(new Error('请求超时'));
    });
  });
}

/**
 * 带重试的下载
 */
async function downloadWithRetry(urlStr, outputDir, index, maxRetries) {
  // 提取或生成时间戳
  let timestamp = extractTimestamp(urlStr);
  if (!timestamp) {
    // 给同一批次中的无时间戳文件追加序号以避免重名
    timestamp = generateTimestamp();
  }

  const ext = getExtension(urlStr);
  let filename = `IMG_${timestamp}${ext}`;

  // 避免文件名冲突
  let outputPath = path.join(outputDir, filename);
  let counter = 1;
  while (fs.existsSync(outputPath)) {
    filename = `IMG_${timestamp}_${counter}${ext}`;
    outputPath = path.join(outputDir, filename);
    counter++;
  }

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const headers = await downloadFile(urlStr, outputPath);

      // 如果URL中没有有效扩展名，尝试用Content-Type更正
      const ctExt = extFromContentType(headers['content-type']);
      if (ctExt && ctExt !== ext) {
        const baseName = path.basename(outputPath, ext);
        const newPath = path.join(path.dirname(outputPath), baseName + ctExt);
        if (!fs.existsSync(newPath)) {
          fs.renameSync(outputPath, newPath);
          outputPath = newPath;
          filename = path.basename(newPath);
        }
      }

      console.log(`  ✓ [${index}] ${filename} (来源: ${urlStr})`);
      return { url: urlStr, filename, success: true };
    } catch (err) {
      console.log(`  ✗ [${index}] 第${attempt}次尝试失败: ${err.message} (${urlStr})`);
      // 清理可能的残留文件
      if (fs.existsSync(outputPath)) {
        fs.unlinkSync(outputPath);
      }
      if (attempt < maxRetries) {
        await delay(RETRY_DELAY_MS * attempt);
      }
    }
  }

  return { url: urlStr, filename: null, success: false };
}

/**
 * 控制并发的批量下载
 */
async function batchDownload(urls, outputDir, maxRetries, concurrentLimit) {
  const results = [];
  let activeCount = 0;
  let nextIndex = 0;

  return new Promise((resolve) => {
    function startNext() {
      while (activeCount < concurrentLimit && nextIndex < urls.length) {
        const i = nextIndex++;
        activeCount++;
        downloadWithRetry(urls[i], outputDir, i + 1, maxRetries).then((result) => {
          results.push(result);
          activeCount--;
          if (results.length === urls.length) {
            resolve(results);
          } else {
            startNext();
          }
        });
      }
    }
    startNext();
  });
}

// ============ 主程序 ============

async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    console.log(`
图片批量下载工具 - 从URL列表下载图片并以时间戳重命名

用法:
  node src/downloader.js <urls.txt> [选项]

参数:
  <urls.txt>        包含图片URL的文本文件（每行一个URL，#开头为注释）

选项:
  -o, --output <dir>    输出目录（默认: ./downloads）
  -r, --retries <n>     最大重试次数（默认: 3）
  -c, --concurrent <n>  并发下载数（默认: 5）
  -h, --help            显示帮助信息

示例:
  node src/downloader.js urls.txt
  node src/downloader.js urls.txt -o ./images -r 5
  node src/downloader.js urls.txt -o ./output -c 3

输入文件格式（urls.txt）:
  https://example.com/photo1.jpg
  https://example.com/IMG_20240329_143022.png
  # 这是注释行，会被忽略
  https://example.com/photo3.jpeg
`);
    process.exit(0);
  }

  const inputFile = args[0];
  let outputDir = DEFAULT_OUTPUT_DIR;
  let maxRetries = DEFAULT_MAX_RETRIES;
  let concurrent = CONCURRENT_LIMIT;

  // 解析命令行参数
  for (let i = 1; i < args.length; i++) {
    if ((args[i] === '-o' || args[i] === '--output') && args[i + 1]) {
      outputDir = args[++i];
    } else if ((args[i] === '-r' || args[i] === '--retries') && args[i + 1]) {
      maxRetries = parseInt(args[++i], 10);
    } else if ((args[i] === '-c' || args[i] === '--concurrent') && args[i + 1]) {
      concurrent = parseInt(args[++i], 10);
    }
  }

  // 验证输入文件
  if (!fs.existsSync(inputFile)) {
    console.error(`错误: 输入文件不存在 - ${inputFile}`);
    process.exit(1);
  }

  // 读取URL列表
  const urls = readUrlList(inputFile);
  if (urls.length === 0) {
    console.error('错误: URL列表为空');
    process.exit(1);
  }

  // 创建输出目录
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  console.log(`\n========================================`);
  console.log(`  图片批量下载工具`);
  console.log(`========================================`);
  console.log(`  输入文件:   ${inputFile}`);
  console.log(`  URL数量:    ${urls.length}`);
  console.log(`  输出目录:   ${path.resolve(outputDir)}`);
  console.log(`  最大重试:   ${maxRetries}次`);
  console.log(`  并发下载:   ${concurrent}`);
  console.log(`========================================\n`);

  const startTime = Date.now();
  const results = await batchDownload(urls, outputDir, maxRetries, concurrent);
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  // 统计结果
  const succeeded = results.filter((r) => r.success);
  const failed = results.filter((r) => !r.success);

  console.log(`\n========================================`);
  console.log(`  下载完成！耗时: ${elapsed}s`);
  console.log(`  成功: ${succeeded.length}  失败: ${failed.length}  总计: ${results.length}`);
  console.log(`========================================`);

  if (failed.length > 0) {
    console.log(`\n失败的URL:`);
    failed.forEach((r) => console.log(`  - ${r.url}`));

    // 将失败URL写入文件以便重试
    const failedFile = path.join(outputDir, 'failed_urls.txt');
    fs.writeFileSync(failedFile, failed.map((r) => r.url).join('\n') + '\n');
    console.log(`\n失败URL已保存到: ${failedFile}`);
    console.log(`可重新运行: node src/downloader.js ${failedFile} -o ${outputDir}`);
  }
}

main().catch((err) => {
  console.error('程序异常:', err.message);
  process.exit(1);
});
