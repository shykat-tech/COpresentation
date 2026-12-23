import { Body, Controller, Post } from '@nestjs/common';
import { AiService, EditDeckRequest, EditElementRequest, EditSlideRequest, FindScreenRequest, LineArtRequest, SceneRequest, TemplateDesignRequest, WidgetRequest } from './ai.service';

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

  /** One instruction for the whole deck (or the picked slides): returns a plan the editor carries out. */
  @Post('edit-deck')
  async editDeck(@Body() body: EditDeckRequest) {
    return this.ai.editDeck(body);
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

  /** Write or change an interactive element (one self-contained HTML page in the slide's look). */
  @Post('widget')
  async widget(@Body() body: WidgetRequest) {
    return this.ai.widget(body);
  }

  /** A template look from a description (fonts, page colors, layers, scenes, cards…), applied in the browser. */
  @Post('template-design')
  async templateDesign(@Body() body: TemplateDesignRequest) {
    return this.ai.templateDesign(body);
  }

  /** Draw or change a line-art illustration from a description (SVG, reduced to safe path data). */
  @Post('lineart')
  async lineArt(@Body() body: LineArtRequest) {
    return this.ai.lineArt(body);
  }
}
