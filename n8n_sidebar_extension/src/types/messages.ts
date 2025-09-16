export enum MessageType {
  GET_SERVERS = 'GET_SERVERS',
  SAVE_SERVER = 'SAVE_SERVER',
  DELETE_SERVER = 'DELETE_SERVER',
  EXECUTE_WEBHOOK = 'EXECUTE_WEBHOOK',
  GET_WORKFLOWS = 'GET_WORKFLOWS',
  GET_EXECUTIONS = 'GET_EXECUTIONS',
  GET_EXECUTION = 'GET_EXECUTION',
  SCHEDULE_WORKFLOW = 'SCHEDULE_WORKFLOW',
  CANCEL_SCHEDULE = 'CANCEL_SCHEDULE',
}

export type MessageHandler = (payload?: any) => Promise<any>

export interface ExtensionMessage {
  type: MessageType
  payload?: any
}

export interface MessageResponse {
  success: boolean
  data?: any
  error?: string
}