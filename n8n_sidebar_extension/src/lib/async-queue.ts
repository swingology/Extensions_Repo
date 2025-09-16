import { AsyncJob } from '@/types'
import { StorageManager } from './storage'

export class AsyncJobQueue {
  private running = new Map<string, Promise<any>>()
  private maxConcurrency = 2
  private storage: StorageManager

  constructor() {
    this.storage = StorageManager.getInstance()
    this.loadConcurrencySettings()
  }

  private async loadConcurrencySettings() {
    const settings = await this.storage.getSettings()
    this.maxConcurrency = settings.maxConcurrentJobs
  }

  async enqueue(request: {
    type: 'webhook'
    serverId: string
    url: string
    method: string
    headers: Record<string, string>
    body?: string
  }): Promise<string> {
    const job: AsyncJob = {
      id: crypto.randomUUID(),
      serverId: request.serverId,
      workflowRef: { webhookUrl: request.url },
      request: {
        url: request.url,
        method: request.method,
        headers: request.headers,
        body: request.body
      },
      state: 'queued',
      attempts: 0,
      createdAt: Date.now(),
      lastUpdateAt: Date.now()
    }

    await this.storage.saveAsyncJob(job)
    this.processQueue()
    return job.id
  }

  private async processQueue(): Promise<void> {
    if (this.running.size >= this.maxConcurrency) {
      return
    }

    const jobs = await this.storage.getAsyncJobs()
    const queuedJobs = jobs
      .filter(job => job.state === 'queued')
      .sort((a, b) => a.createdAt - b.createdAt)

    for (const job of queuedJobs) {
      if (this.running.size >= this.maxConcurrency) {
        break
      }

      if (!this.running.has(job.id)) {
        const execution = this.executeJob(job)
        this.running.set(job.id, execution)
        
        execution.finally(() => {
          this.running.delete(job.id)
          this.processQueue() // Process next jobs
        })
      }
    }
  }

  private async executeJob(job: AsyncJob): Promise<void> {
    try {
      // Update to dispatching state
      await this.updateJobState(job.id, 'dispatching')

      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 30000) // 30s timeout

      // Update to running state
      await this.updateJobState(job.id, 'running')
      
      const startTime = Date.now()
      const response = await fetch(job.request.url, {
        method: job.request.method,
        headers: job.request.headers,
        body: job.request.body,
        signal: controller.signal
      })

      clearTimeout(timeoutId)
      const duration = Date.now() - startTime

      const responseBody = await response.text().catch(() => '')

      // Update job with outcome
      await this.storage.updateAsyncJob(job.id, {
        state: 'completed',
        lastUpdateAt: Date.now(),
        outcome: {
          status: response.status,
          statusText: response.statusText,
          body: responseBody,
          duration
        }
      })

      // Try to extract execution ID from response
      const executionId = this.extractExecutionId(response, responseBody)
      if (executionId) {
        await this.storage.updateAsyncJob(job.id, { executionId })
        this.startExecutionPolling(job.id, job.serverId, executionId)
      }

    } catch (error) {
      await this.handleJobError(job, error as Error)
    }
  }

  private async updateJobState(jobId: string, state: AsyncJob['state']): Promise<void> {
    await this.storage.updateAsyncJob(jobId, {
      state,
      lastUpdateAt: Date.now()
    })
  }

  private extractExecutionId(response: Response, body: string): string | null {
    // Try to extract execution ID from response headers
    const executionId = response.headers.get('x-execution-id') || 
                       response.headers.get('execution-id')
    
    if (executionId) return executionId

    // Try to extract from response body
    try {
      const data = JSON.parse(body)
      return data.executionId || data.id || null
    } catch {
      return null
    }
  }

  private async handleJobError(job: AsyncJob, error: Error): Promise<void> {
    const maxRetries = 3
    const newAttempts = job.attempts + 1

    if (newAttempts < maxRetries) {
      // Exponential backoff retry
      const delay = Math.min(1000 * Math.pow(2, newAttempts), 30000)
      
      setTimeout(() => {
        this.storage.updateAsyncJob(job.id, {
          state: 'queued',
          attempts: newAttempts,
          lastUpdateAt: Date.now()
        }).then(() => this.processQueue())
      }, delay)
    } else {
      // Mark as failed
      await this.storage.updateAsyncJob(job.id, {
        state: 'failed',
        attempts: newAttempts,
        lastUpdateAt: Date.now(),
        outcome: {
          status: 0,
          statusText: error.message,
          duration: 0
        }
      })
    }
  }

  private async startExecutionPolling(jobId: string, serverId: string, executionId: string): Promise<void> {
    // Get server details for API access
    const servers = await this.storage.getServers()
    const server = servers.find(s => s.id === serverId)
    
    if (!server || !server.apiToken) {
      return // Can't poll without API access
    }

    const pollExecution = async (): Promise<void> => {
      try {
        const response = await fetch(`${server.baseUrl}/api/v1/executions/${executionId}`, {
          headers: {
            ...(server.apiToken && { 'X-N8N-API-KEY': server.apiToken }),
            'Content-Type': 'application/json'
          }
        })

        if (response.ok) {
          const execution = await response.json()
          const isTerminal = ['success', 'error', 'crashed'].includes(execution.status)
          
          if (isTerminal) {
            // Update job with final execution status
            const existingJob = (await this.storage.getAsyncJobs()).find(j => j.id === jobId)
            await this.storage.updateAsyncJob(jobId, {
              outcome: {
                ...existingJob?.outcome,
                status: execution.status === 'success' ? 200 : 500,
                statusText: execution.status,
                duration: existingJob?.outcome?.duration || 0
              }
            })
          } else {
            // Continue polling
            setTimeout(pollExecution, 2000)
          }
        }
      } catch (error) {
        console.warn('Failed to poll execution status:', error)
      }
    }

    // Start polling after a short delay
    setTimeout(pollExecution, 1000)
  }

  async cancelJob(jobId: string): Promise<void> {
    await this.updateJobState(jobId, 'cancelled')
    // Remove from running jobs if present
    this.running.delete(jobId)
  }

  async getJobStatus(jobId: string): Promise<AsyncJob | null> {
    const jobs = await this.storage.getAsyncJobs()
    return jobs.find(j => j.id === jobId) || null
  }
}