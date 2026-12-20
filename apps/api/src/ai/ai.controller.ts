import { Body, Controller, Post } from '@nestjs/common';
import { AiService, EditElementRequest, EditSlideRequest, FindScreenRequest, LineArtRequest, SceneRequest } from './ai.service';

@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Post('edit-element')
  async editElement(@Body() body: EditElementRequest) {
    return { element: await this.ai.editElement(body) };
  }

  /** One instruction for the whole slide: returns the elements that changed, by path. */
  @Post('edit-slide')
  async editSlide(@Body() body: EditSlideRequest) {
    return this.ai.editSlide(body);
  }

  /** Mockup library: find the screen in a device photo whose screen isn't see-through. */
  @Post('find-screen')
  async findScreen(@Body() body: FindScreenRequest) {
    return this.ai.findScreen(body);
  }

  /** Write or change a custom background scene (HTML) from a description. */
  @Post('scene')
  async scene(@Body() body: SceneRequest) {
    return this.ai.scene(body);
  }

  /** Draw or change a line-art illustration from a description (SVG, reduced to safe path data). */
  @Post('lineart')
  async lineArt(@Body() body: LineArtRequest) {
    return this.ai.lineArt(body);
  }
}
