import { Body, Controller, Post } from '@nestjs/common';
import { AiService, EditElementRequest } from './ai.service';

@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Post('edit-element')
  async editElement(@Body() body: EditElementRequest) {
    return { element: await this.ai.editElement(body) };
  }
}
