export const metrics = {
  requestsTotal: 0,
  errorsTotal: 0,
  totalLatencyMs: 0,
  aiRequestsTotal: 0,
  aiFallbacksTotal: 0,
  recordRequest(latencyMs: number, isError: boolean) {
    this.requestsTotal += 1;
    this.totalLatencyMs += latencyMs;
    if (isError) this.errorsTotal += 1;
  },
  snapshot() {
    return {
      requestsTotal: this.requestsTotal,
      errorsTotal: this.errorsTotal,
      avgLatencyMs: this.requestsTotal > 0 ? Math.round(this.totalLatencyMs / this.requestsTotal) : 0,
      aiRequestsTotal: this.aiRequestsTotal,
      aiFallbacksTotal: this.aiFallbacksTotal,
    };
  },
};
