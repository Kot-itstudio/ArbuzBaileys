import type {
  BusinessAgent,
  GetCatalogOptions,
  ProductCreate,
  ProductUpdate,
  WAMediaUpload,
} from '../baileys.js';
import type { ArbClient } from '../client/create-client.js';

type Socket = ArbClient['socket'];

export interface BusinessManager {
  getProfile(jid: string): ReturnType<Socket['getBusinessProfile']>;
  updateProfile(props: Parameters<Socket['updateBussinesProfile']>[0]): ReturnType<Socket['updateBussinesProfile']>;
  updateCoverPhoto(photo: WAMediaUpload): ReturnType<Socket['updateCoverPhoto']>;
  removeCoverPhoto(id: string): ReturnType<Socket['removeCoverPhoto']>;
  getCatalog(options?: GetCatalogOptions): ReturnType<Socket['getCatalog']>;
  getCollections(jid?: string, limit?: number): ReturnType<Socket['getCollections']>;
  createProduct(product: ProductCreate): ReturnType<Socket['productCreate']>;
  updateProduct(productId: string, update: ProductUpdate): ReturnType<Socket['productUpdate']>;
  deleteProducts(productIds: string[]): ReturnType<Socket['productDelete']>;
  getOrderDetails(orderId: string, tokenBase64: string): ReturnType<Socket['getOrderDetails']>;
  listAgents(): ReturnType<Socket['getAgents']>;
  getAssignedAgent(jid: string): ReturnType<Socket['getChatAssignment']>;
  getAssignedChats(agent: string | BusinessAgent): ReturnType<Socket['getAssignedChats']>;
  assignChat(jid: string, agent: string | BusinessAgent): ReturnType<Socket['assignChat']>;
  unassignChat(jid: string): ReturnType<Socket['unassignChat']>;
  addLabel(jid: string, labels: Parameters<Socket['addLabel']>[1]): ReturnType<Socket['addLabel']>;
  addChatLabel(jid: string, labelId: string): ReturnType<Socket['addChatLabel']>;
  removeChatLabel(jid: string, labelId: string): ReturnType<Socket['removeChatLabel']>;
  addMessageLabel(jid: string, messageId: string, labelId: string): ReturnType<Socket['addMessageLabel']>;
  removeMessageLabel(jid: string, messageId: string, labelId: string): ReturnType<Socket['removeMessageLabel']>;
  upsertQuickReply(quickReply: Parameters<Socket['addOrEditQuickReply']>[0]): ReturnType<Socket['addOrEditQuickReply']>;
  removeQuickReply(timestamp: string): ReturnType<Socket['removeQuickReply']>;
}

export function createBusinessManager(client: ArbClient): BusinessManager {
  return {
    getProfile: (jid) => client.socket.getBusinessProfile(jid),
    updateProfile: (props) => client.socket.updateBussinesProfile(props),
    updateCoverPhoto: (photo) => client.socket.updateCoverPhoto(photo),
    removeCoverPhoto: (id) => client.socket.removeCoverPhoto(id),
    getCatalog: (options = {}) => client.socket.getCatalog(options),
    getCollections: (jid, limit) => client.socket.getCollections(jid, limit),
    createProduct: (product) => client.socket.productCreate(product),
    updateProduct: (productId, update) => client.socket.productUpdate(productId, update),
    deleteProducts: (productIds) => client.socket.productDelete(productIds),
    getOrderDetails: (orderId, tokenBase64) => client.socket.getOrderDetails(orderId, tokenBase64),
    listAgents: () => client.socket.getAgents(),
    getAssignedAgent: (jid) => client.socket.getChatAssignment(jid),
    getAssignedChats: (agent) => client.socket.getAssignedChats(agent),
    assignChat: (jid, agent) => client.socket.assignChat(jid, agent),
    unassignChat: (jid) => client.socket.unassignChat(jid),
    addLabel: (jid, labels) => client.socket.addLabel(jid, labels),
    addChatLabel: (jid, labelId) => client.socket.addChatLabel(jid, labelId),
    removeChatLabel: (jid, labelId) => client.socket.removeChatLabel(jid, labelId),
    addMessageLabel: (jid, messageId, labelId) =>
      client.socket.addMessageLabel(jid, messageId, labelId),
    removeMessageLabel: (jid, messageId, labelId) =>
      client.socket.removeMessageLabel(jid, messageId, labelId),
    upsertQuickReply: (quickReply) => client.socket.addOrEditQuickReply(quickReply),
    removeQuickReply: (timestamp) => client.socket.removeQuickReply(timestamp),
  };
}
