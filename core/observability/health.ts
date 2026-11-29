/**
 * NANDI Health & Kubernetes Probe Engine
 * 
 * Implements /healthz (liveness) and /readyz (readiness) probes
 * for Kubernetes, Docker, and container orchestrator deployment.
 */

import type { IDatabaseAdapter } from '../storage/adapter.js';

export interface ComponentHealth {
  status: 'up' | 'down' | 'degraded';
  latency_ms?: number;
  details?: Record<string, any>;
  error?: string;
}

export interface ReadinessReport {
  status: 'ready' | 'not_ready';
  timestamp: string;
  uptime_seconds: number;
  components: {
    database: ComponentHealth;
    memory: ComponentHealth;
    system: ComponentHealth;
  };
}

export class HealthChecker {
  constructor(private adapter?: IDatabaseAdapter) {}

  public getLivenessReport(): { status: 'ok'; timestamp: string; uptime_seconds: number } {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime_seconds: Math.floor(process.uptime())
    };
  }

  public async getReadinessReport(adapter?: IDatabaseAdapter): Promise<{ isReady: boolean; report: ReadinessReport }> {
    const activeAdapter = adapter || this.adapter;
    const report: ReadinessReport = {
      status: 'ready',
      timestamp: new Date().toISOString(),
      uptime_seconds: Math.floor(process.uptime()),
      components: {
        database: { status: 'down' },
        memory: { status: 'up' },
        system: { status: 'up' }
      }
    };

    let isReady = true;

    // 1. Database Connectivity Probe
    if (activeAdapter) {
      const start = Date.now();
      try {
        await activeAdapter.query('SELECT 1');
        const latency = Date.now() - start;
        report.components.database = {
          status: 'up',
          latency_ms: latency,
          details: {
            dialect: activeAdapter.dialect || 'sqlite'
          }
        };
      } catch (err: any) {
        isReady = false;
        report.components.database = {
          status: 'down',
          error: err.message || 'Database ping query failed'
        };
      }
    } else {
      report.components.database = {
        status: 'degraded',
        details: { note: 'No database adapter registered' }
      };
    }

    // 2. Memory Usage Probe
    const mem = process.memoryUsage();
    const heapUsedMb = Math.round(mem.heapUsed / (1024 * 1024));
    const rssMb = Math.round(mem.rss / (1024 * 1024));
    report.components.memory = {
      status: heapUsedMb > 1500 ? 'degraded' : 'up',
      details: {
        heap_used_mb: heapUsedMb,
        rss_mb: rssMb
      }
    };

    // 3. System Node Environment
    report.components.system = {
      status: 'up',
      details: {
        node_version: process.version,
        platform: process.platform,
        pid: process.pid
      }
    };

    report.status = isReady ? 'ready' : 'not_ready';
    return { isReady, report };
  }
}
