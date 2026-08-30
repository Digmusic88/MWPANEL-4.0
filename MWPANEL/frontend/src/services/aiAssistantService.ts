import apiClient from './apiClient';

export interface AIResponseOptions {
  tone?: 'formal' | 'empático' | 'informativo' | 'neutro';
  messageContext?: string[];
  senderRole?: string;
  recipientRole?: string;
  relatedStudent?: string;
}

export interface AIResponse {
  content: string;
  suggestions?: string[];
  confidence?: number;
}

interface AIComposeOptions {
  recipientId?: string;
  recipientName?: string;
  relatedStudent?: string;
  messageType?: 'announcement' | 'direct' | 'concern' | 'question' | 'request';
  tone?: 'formal' | 'empático' | 'informativo' | 'neutro';
}

class AIAssistantService {
  async generateResponse(
    messageContent: string,
    options: AIResponseOptions = {}
  ): Promise<AIResponse> {
    try {
      const response = await apiClient.post('/communications/ai/generate-response', {
        messageContent,
        options,
      });
      
      return response.data;
    } catch (error) {
      console.error('Error generating AI response:', error);
      throw new Error('No se pudo generar una respuesta automática');
    }
  }

  async composeMessage(
    intention: string,
    options: AIComposeOptions = {}
  ): Promise<AIResponse> {
    try {
      const response = await apiClient.post('/communications/ai/compose-message', {
        intention,
        ...options,
      });
      
      return response.data;
    } catch (error) {
      console.error('Error composing AI message:', error);
      throw new Error('No se pudo componer el mensaje automático');
    }
  }

  async isAIEnabled(): Promise<boolean> {
    try {
      const response = await apiClient.get('/communications/ai/status');
      return response.data.enabled;
    } catch (error) {
      console.error('Error checking AI status:', error);
      return false;
    }
  }

  async validateUserPermissions(): Promise<boolean> {
    try {
      const response = await apiClient.get('/communications/ai/permissions');
      return response.data.canUseAI;
    } catch (error) {
      console.error('Error checking AI permissions:', error);
      return false;
    }
  }

  // Entrega la respuesta completa sin retrasos artificiales.
  async deliverResponse(
    content: string,
    onUpdate: (text: string, isComplete: boolean) => void,
    _speed: number = 50
  ): Promise<void> {
    onUpdate(content, true);
  }

  // Plantillas rápidas predefinidas
  getQuickTemplates(userRole: string): { [key: string]: string } {
    const baseTemplates = {
      'Gracias': 'Gracias por su mensaje. Lo he recibido correctamente.',
      'Revisión': 'Gracias por la información. Lo revisaré con calma y le responderé pronto.',
      'Confirmación': 'Confirmado. Procederemos según lo acordado.',
      'Disculpas': 'Disculpe las molestias. Trabajaremos para resolver esta situación.',
    };

    if (userRole === 'teacher') {
      return {
        ...baseTemplates,
        'Reunión padre': 'Gracias por su consulta. Me gustaría programar una reunión para conversar sobre {estudiante} con más detalle.',
        'Progreso estudiante': 'El progreso de {estudiante} ha sido satisfactorio. Le mantendré informado de cualquier novedad.',
        'Tarea pendiente': 'He notado que {estudiante} tiene algunas tareas pendientes. Sería conveniente reforzar el estudio en casa.',
        'Comportamiento': 'Quería comentarle sobre el comportamiento de {estudiante} en clase. Me gustaría conversar con usted.',
      };
    }

    if (userRole === 'admin') {
      return {
        ...baseTemplates,
        'Comunicado': 'Estimadas familias, les informamos sobre los siguientes cambios y actualizaciones.',
        'Evento': 'Les recordamos el próximo evento escolar. Por favor, confirmen su asistencia.',
        'Normativa': 'Queremos recordarles las siguientes normas y procedimientos del centro.',
        'Horario': 'Les comunicamos los cambios en el horario escolar que entrarán en vigor próximamente.',
      };
    }

    return baseTemplates;
  }
}

export default new AIAssistantService();
export type { AIComposeOptions };
