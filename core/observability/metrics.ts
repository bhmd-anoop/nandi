/**
 * NANDI Observability & Prometheus Metrics Engine
 * 
 * Zero-dependency metrics collection and Prometheus exposition format generation
 * for Docker, Kubernetes, AWS ECS, and Grafana scraping.
 */

export interface MetricLabels {
  [key: string]: string | number;
}

interface CounterEntry {
  labels: MetricLabels;
  value: number;
}

interface GaugeEntry {
  labels: MetricLabels;
  value: number;
}

interface HistogramBucket {
  le: number;
  count: number;
}

interface HistogramEntry {
  labels: MetricLabels;
  buckets: HistogramBucket[];
  sum: number;
  count: number;
}

const DEFAULT_HTTP_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const DEFAULT_DB_BUCKETS = [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1];

function formatLabels(labels: MetricLabels): string {
  const entries = Object.entries(labels);
  if (entries.length === 0) return '';
  const inner = entries
    .map(([k, v]) => `${k}="${String(v).replace(/"/g, '\\"')}"`)
    .join(',');
  return `{${inner}}`;
}

function labelsMatch(a: MetricLabels, b: MetricLabels): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => String(a[k]) === String(b[k]));
}

export class MetricsCollector {
  private startTime = Date.now();
  private counters = new Map<string, CounterEntry[]>();
  private gauges = new Map<string, GaugeEntry[]>();
  private histograms = new Map<string, { buckets: number[]; entries: HistogramEntry[] }>();

  constructor() {
    this.registerDefaults();
  }

  private registerDefaults(): void {
    this.histograms.set('nandi_http_request_duration_seconds', {
      buckets: DEFAULT_HTTP_BUCKETS,
      entries: []
    });
    this.histograms.set('nandi_database_query_duration_seconds', {
      buckets: DEFAULT_DB_BUCKETS,
      entries: []
    });
  }

  public incrementCounter(name: string, labels: MetricLabels = {}, inc = 1): void {
    if (!this.counters.has(name)) {
      this.counters.set(name, []);
    }
    const list = this.counters.get(name)!;
    const existing = list.find((e) => labelsMatch(e.labels, labels));
    if (existing) {
      existing.value += inc;
    } else {
      list.push({ labels, value: inc });
    }
  }

  public setGauge(name: string, value: number, labels: MetricLabels = {}): void {
    if (!this.gauges.has(name)) {
      this.gauges.set(name, []);
    }
    const list = this.gauges.get(name)!;
    const existing = list.find((e) => labelsMatch(e.labels, labels));
    if (existing) {
      existing.value = value;
    } else {
      list.push({ labels, value });
    }
  }

  public observeHistogram(name: string, value: number, labels: MetricLabels = {}): void {
    let hist = this.histograms.get(name);
    if (!hist) {
      hist = { buckets: DEFAULT_HTTP_BUCKETS, entries: [] };
      this.histograms.set(name, hist);
    }

    let entry = hist.entries.find((e) => labelsMatch(e.labels, labels));
    if (!entry) {
      entry = {
        labels,
        buckets: hist.buckets.map((le) => ({ le, count: 0 })),
        sum: 0,
        count: 0
      };
      hist.entries.push(entry);
    }

    entry.count++;
    entry.sum += value;
    for (const b of entry.buckets) {
      if (value <= b.le) {
        b.count++;
      }
    }
  }

  public recordHttpRequest(method: string, path: string, statusCode: number, durationMs: number): void {
    const durationSeconds = durationMs / 1000;
    const normalizedPath = this.normalizePath(path);
    const labels = {
      method: method.toUpperCase(),
      path: normalizedPath,
      status: statusCode
    };

    this.incrementCounter('nandi_http_requests_total', labels);
    this.observeHistogram('nandi_http_request_duration_seconds', durationSeconds, {
      method: method.toUpperCase(),
      path: normalizedPath
    });
  }

  public recordDbQuery(adapter: string, operation: string, durationMs: number): void {
    const durationSeconds = durationMs / 1000;
    const labels = { adapter, operation };
    this.incrementCounter('nandi_database_queries_total', labels);
    this.observeHistogram('nandi_database_query_duration_seconds', durationSeconds, labels);
  }

  private normalizePath(path: string): string {
    // Strip query parameters
    const clean = path.split('?')[0];
    // Replace UUIDs and alphanumeric IDs with :id placeholder for clean cardinality
    return clean
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
      .replace(/\/[a-zA-Z0-9_-]{20,}/g, '/:id');
  }

  /**
   * Generates standard Prometheus exposition text format
   */
  public toPrometheusText(): string {
    const lines: string[] = [];

    // System Gauges
    const mem = process.memoryUsage();
    this.setGauge('nandi_memory_heap_used_bytes', mem.heapUsed);
    this.setGauge('nandi_memory_heap_total_bytes', mem.heapTotal);
    this.setGauge('nandi_memory_rss_bytes', mem.rss);
    this.setGauge('nandi_uptime_seconds', (Date.now() - this.startTime) / 1000);

    // Render Counters
    for (const [name, entries] of this.counters.entries()) {
      lines.push(`# HELP ${name} Total count of ${name}`);
      lines.push(`# TYPE ${name} counter`);
      for (const entry of entries) {
        lines.push(`${name}${formatLabels(entry.labels)} ${entry.value}`);
      }
    }

    // Render Gauges
    for (const [name, entries] of this.gauges.entries()) {
      lines.push(`# HELP ${name} Current value of ${name}`);
      lines.push(`# TYPE ${name} gauge`);
      for (const entry of entries) {
        lines.push(`${name}${formatLabels(entry.labels)} ${entry.value}`);
      }
    }

    // Render Histograms
    for (const [name, hist] of this.histograms.entries()) {
      lines.push(`# HELP ${name} Duration histogram of ${name}`);
      lines.push(`# TYPE ${name} histogram`);
      for (const entry of hist.entries) {
        for (const b of entry.buckets) {
          const bucketLabels = { ...entry.labels, le: b.le };
          lines.push(`${name}_bucket${formatLabels(bucketLabels)} ${b.count}`);
        }
        const infLabels = { ...entry.labels, le: '+Inf' };
        lines.push(`${name}_bucket${formatLabels(infLabels)} ${entry.count}`);
        lines.push(`${name}_sum${formatLabels(entry.labels)} ${entry.sum.toFixed(6)}`);
        lines.push(`${name}_count${formatLabels(entry.labels)} ${entry.count}`);
      }
    }

    return lines.join('\n') + '\n';
  }

  public reset(): void {
    this.counters.clear();
    this.gauges.clear();
    this.histograms.clear();
    this.registerDefaults();
  }
}

export const metrics = new MetricsCollector();
