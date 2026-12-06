
import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';

import { AiAssistantService } from './ai-assistant.service';

type ChatBody = {
  message?: unknown;
  language?: unknown;
};

interface StreamingResponse {
  destroyed: boolean;
  setHeader(name: string, value: string): void;
  flushHeaders(): void;
  write(data: string): boolean;
  end(): void;
}

@Controller('ai-assistant')
export class AiAssistantController {
  constructor(
    private readonly assistant: AiAssistantService,
  ) {}

  private validateBody(body: ChatBody) {
    const message =
      typeof body?.message === 'string'
        ? body.message.trim()
        : '';

    const language =
      typeof body?.language === 'string'
        ? body.language.trim()
        : 'auto';

    if (!message) {
      throw new HttpException(
        'Please enter a message.',
        HttpStatus.BAD_REQUEST,
      );
    }

    if (message.length > 2000) {
      throw new HttpException(
        'Message must be 2000 characters or fewer.',
        HttpStatus.BAD_REQUEST,
      );
    }

    if (language.length > 40) {
      throw new HttpException(
        'Language value is too long.',
        HttpStatus.BAD_REQUEST,
      );
    }

    return {
      message,
      language: language || 'auto',
    };
  }

  @Get('status')
  async status() {
    return this.assistant.status();
  }

  @Post('chat')
  async chat(@Body() body: ChatBody) {
    const { message, language } = this.validateBody(body);

    return this.assistant.chat(message, language);
  }

  @Post('chat/stream')
  async streamChat(
    @Body() body: ChatBody,
    @Res() response: StreamingResponse,
  ) {
    const { message, language } = this.validateBody(body);

    response.setHeader(
      'Content-Type',
      'application/x-ndjson; charset=utf-8',
    );

    response.setHeader(
      'Cache-Control',
      'no-cache, no-transform',
    );

    response.setHeader(
      'X-Accel-Buffering',
      'no',
    );

    response.flushHeaders();

    try {
      for await (
        const token of this.assistant.streamChat(message, language)
      ) {
        if (response.destroyed) return;

        response.write(
          JSON.stringify({
            type: 'token',
            token,
          }) + '\n',
        );
      }

      if (!response.destroyed) {
        response.write(
          JSON.stringify({
            type: 'done',
          }) + '\n',
        );
      }
    } catch (error) {
      if (!response.destroyed) {
        const errorMessage =
          error instanceof HttpException
            ? error.message
            : 'AI response failed. Please try again.';

        response.write(
          JSON.stringify({
            type: 'error',
            message: errorMessage,
          }) + '\n',
        );
      }
    } finally {
      if (!response.destroyed) {
        response.end();
      }
    }
  }
}
