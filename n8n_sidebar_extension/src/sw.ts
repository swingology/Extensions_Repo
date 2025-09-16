import { MessageType, MessageHandler } from './types/messages';
import { StorageManager } from './lib/storage';
import { AsyncJobQueue } from './lib/async-queue';
import { ScheduleService } from './lib/services/schedule-service';

class ServiceWorker {
  private storageManager: StorageManager;
  private jobQueue: AsyncJobQueue;
  private scheduleService: ScheduleService;

  constructor() {
    console.log('SW: Service worker initializing...');
    this.storageManager = new StorageManager();
    this.jobQueue = new AsyncJobQueue();
    this.scheduleService = new ScheduleService();
    this.setupEventListeners();
    this.initializeServices();
    console.log('SW: Service worker initialized successfully');
  }

  private async initializeServices() {
    try {
      await this.scheduleService.initialize();
      // Ensure side panel behavior is set on service worker startup
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
      console.log('SW: Side panel behavior initialized');
    } catch (error) {
      console.error('Failed to initialize services:', error);
    }
  }

  private setupEventListeners() {
    console.log('SW: Setting up event listeners...');
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      console.log('SW: Message listener triggered');
      this.handleMessage(message, sender, sendResponse);
      return true; // Keep message channel open for async response
    });
    chrome.action.onClicked.addListener(this.handleActionClick.bind(this));
    chrome.commands.onCommand.addListener(this.handleCommand.bind(this));
    chrome.alarms.onAlarm.addListener(this.handleAlarm.bind(this));
    chrome.runtime.onInstalled.addListener(this.handleInstall.bind(this));
    console.log('SW: Event listeners set up successfully');
  }

  private async handleMessage(
    message: any,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response?: any) => void
  ): Promise<void> {
    console.log('SW: Received message:', message.type, message.payload);
    try {
      const handler = this.getMessageHandler(message.type);
      if (handler) {
        console.log('SW: Handler found for', message.type);
        const response = await handler(message.payload);
        console.log('SW: Handler response:', response);
        sendResponse({ success: true, data: response });
      } else {
        console.log('SW: No handler found for message type:', message.type);
        console.log('SW: Available handlers:', Object.keys({
          [MessageType.GET_SERVERS]: true,
          [MessageType.SAVE_SERVER]: true,
          [MessageType.DELETE_SERVER]: true,
          [MessageType.EXECUTE_WEBHOOK]: true,
          [MessageType.GET_WORKFLOWS]: true,
          [MessageType.GET_EXECUTIONS]: true,
          [MessageType.GET_EXECUTION]: true,
          [MessageType.SCHEDULE_WORKFLOW]: true,
          [MessageType.CANCEL_SCHEDULE]: true,
        }));
        sendResponse({ success: false, error: 'Unknown message type: ' + message.type });
      }
    } catch (error) {
      console.error('SW Message Error:', error);
      sendResponse({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  }

  private getMessageHandler(type: MessageType): MessageHandler | null {
    const handlers: Record<MessageType, MessageHandler> = {
      [MessageType.GET_SERVERS]: () => this.storageManager.getServers(),
      [MessageType.SAVE_SERVER]: (payload) => this.storageManager.saveServer(payload),
      [MessageType.DELETE_SERVER]: (payload) => this.storageManager.deleteServer(payload.serverId),
      [MessageType.EXECUTE_WEBHOOK]: (payload) => this.executeWebhook(payload),
      [MessageType.GET_WORKFLOWS]: (payload) => this.getWorkflows(payload.serverId),
      [MessageType.GET_EXECUTIONS]: (payload) => this.getExecutions(payload.serverId, payload.options),
      [MessageType.GET_EXECUTION]: (payload) => this.getExecution(payload.serverId, payload.executionId),
      [MessageType.SCHEDULE_WORKFLOW]: (payload) => this.scheduleWorkflow(payload),
      [MessageType.CANCEL_SCHEDULE]: (payload) => this.cancelSchedule(payload.scheduleId),
    };

    return handlers[type] || null;
  }

  private async handleActionClick(tab: chrome.tabs.Tab) {
    try {
      // Set the panel to open on action click for future clicks
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
      
      // For the current click, explicitly open the panel
      if (tab?.id) {
        await chrome.sidePanel.open({ tabId: tab.id });
      }
    } catch (error) {
      console.error('Failed to open side panel:', error);
    }
  }

  private async handleCommand(command: string) {
    if (command === 'toggle-sidebar') {
      // Get the current active tab
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        // Toggle the side panel for the current tab
        await chrome.sidePanel.open({ tabId: tab.id });
      }
    }
  }

  private async handleAlarm(alarm: chrome.alarms.Alarm) {
    if (alarm.name.startsWith('schedule_')) {
      const scheduleId = alarm.name.replace('schedule_', '');
      await this.executeScheduledWorkflow(scheduleId);
    }
  }

  private async handleInstall(details: chrome.runtime.InstalledDetails) {
    try {
      if (details.reason === 'install' || details.reason === 'update') {
        await this.storageManager.initializeStorage();
        // Set up side panel behavior on installation/update
        await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
        console.log('SW: Side panel behavior set successfully');
      }
    } catch (error) {
      console.error('SW: Failed to set up side panel behavior:', error);
    }
  }

  private async executeWebhook(payload: any) {
    return this.jobQueue.enqueue({
      type: 'webhook',
      serverId: payload.serverId,
      url: payload.url,
      method: payload.method || 'POST',
      headers: payload.headers || {},
      body: payload.body,
    });
  }

  private async getWorkflows(serverId: string) {
    console.log('SW: getWorkflows called for serverId:', serverId)
    const servers = await this.storageManager.getServers();
    const server = servers.find(s => s.id === serverId);
    
    if (!server) {
      console.log('SW: Server not found:', serverId)
      throw new Error('Server not found');
    }

    console.log('SW: Server found:', server.name, 'API Token:', !!server.apiToken)

    if (!server.apiToken) {
      console.log('SW: No API token, returning manual webhooks:', server.manualWebhooks?.length || 0)
      return server.manualWebhooks || [];
    }

    // Fetch workflows from n8n API
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    
    if (server.apiToken) {
      headers['X-N8N-API-KEY'] = server.apiToken;
    }
    
    const url = `${server.baseUrl}/api/v1/workflows`;
    console.log('SW: Fetching from URL:', url)
    
    const response = await fetch(url, {
      headers,
    });

    console.log('SW: Response status:', response.status, response.statusText)

    if (!response.ok) {
      throw new Error(`Failed to fetch workflows: ${response.statusText}`);
    }

    const data = await response.json();
    console.log('SW: API response data:', data)
    const workflows = data.data || [];
    console.log('SW: Returning workflows count:', workflows.length)
    return workflows;
  }

  private async getExecutions(serverId: string, options: any = {}) {
    const servers = await this.storageManager.getServers();
    const server = servers.find(s => s.id === serverId);
    
    if (!server) {
      throw new Error('Server not found');
    }

    if (!server.apiToken) {
      throw new Error('API token required for execution history');
    }

    const url = new URL('/api/v1/executions', server.baseUrl);
    
    // Add query parameters
    if (options.limit) url.searchParams.set('limit', options.limit.toString());
    if (options.workflowId) url.searchParams.set('workflowId', options.workflowId);
    if (options.status) url.searchParams.set('status', options.status);
    if (options.includeData) url.searchParams.set('includeData', 'true');

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'accept': 'application/json',
      'User-Agent': 'n8n-sidebar-extension/0.1.0'
    };
    
    if (server.apiToken) {
      headers['X-N8N-API-KEY'] = server.apiToken;
    }

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(server.timeout || 10000)
    });

    if (!response.ok) {
      if (response.status === 401) {
        throw new Error('Invalid API token or unauthorized access');
      }
      throw new Error(`Failed to fetch execution history: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    return data.data || [];
  }

  private async getExecution(serverId: string, executionId: string) {
    const servers = await this.storageManager.getServers();
    const server = servers.find(s => s.id === serverId);
    
    if (!server) {
      throw new Error('Server not found');
    }

    if (!server.apiToken) {
      throw new Error('API token required for execution details');
    }

    const url = new URL(`/api/v1/executions/${executionId}`, server.baseUrl);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'accept': 'application/json',
      'User-Agent': 'n8n-sidebar-extension/0.1.0'
    };
    
    if (server.apiToken) {
      headers['X-N8N-API-KEY'] = server.apiToken;
    }

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(server.timeout || 10000)
    });

    if (!response.ok) {
      if (response.status === 404) {
        throw new Error('Execution not found');
      }
      if (response.status === 401) {
        throw new Error('Invalid API token or unauthorized access');
      }
      throw new Error(`Failed to fetch execution: ${response.status} ${response.statusText}`);
    }

    return response.json();
  }

  private async scheduleWorkflow(payload: any) {
    const scheduleId = `schedule_${Date.now()}`;
    
    // Save schedule to storage
    await this.storageManager.saveSchedule({
      id: scheduleId,
      ...payload,
      createdAt: Date.now(),
      enabled: true,
    });

    // Create Chrome alarm
    const intervalMinutes = Math.max(1, Math.floor(payload.intervalSeconds / 60));
    await chrome.alarms.create(scheduleId, {
      delayInMinutes: intervalMinutes,
      periodInMinutes: intervalMinutes,
    });

    return { scheduleId };
  }

  private async cancelSchedule(scheduleId: string) {
    await chrome.alarms.clear(scheduleId);
    await this.storageManager.deleteSchedule(scheduleId);
  }

  private async executeScheduledWorkflow(scheduleId: string) {
    try {
      const schedule = await this.storageManager.getSchedule(scheduleId);
      if (!schedule || !schedule.enabled) {
        return;
      }

      await this.executeWebhook({
        serverId: schedule.serverId,
        url: schedule.workflowRef.webhookUrl || '',
        method: schedule.method,
        headers: schedule.headers,
        body: schedule.bodyTemplate,
      });

      // Update last run timestamp
      await this.storageManager.updateScheduleLastRun(scheduleId, Date.now());
    } catch (error) {
      console.error(`Failed to execute scheduled workflow ${scheduleId}:`, error);
    }
  }
}

// Initialize service worker
console.log('SW: Starting service worker initialization...');
try {
  const serviceWorker = new ServiceWorker();
  console.log('SW: Service worker instance created successfully:', serviceWorker);
} catch (error) {
  console.error('SW: Failed to create service worker instance:', error);
}