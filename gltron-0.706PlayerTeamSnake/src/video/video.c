#include "video/video.h"
#include "game/game.h"
#include "filesystem/path.h"

#include "Nebu_video.h"
#include "Nebu_input.h"
#include "Nebu_scripting.h"
#ifdef __EMSCRIPTEN__
#include <emscripten.h>
EM_JS(int, web_local_riders, (int player), {
  return (Module.webLocalCounts && Module.webLocalCounts[player]) || 1;
});
EM_JS(int, web_visible_rider, (int player), {
  return Module.webVisibleSlots===undefined || (Module.webVisibleSlots & (1<<player)) ? 1 : 0;
});
EM_JS(double, web_view_aspect, (), { return Module.webViewAspect || 0; });
EM_JS(int, web_tile_width, (), { return Module.webTileWidth || 1024; });
static int web_tile_height(void) { return web_tile_width()*9/16; }
#endif

void displayGame(void) {
  drawGame();
#ifdef __EMSCRIPTEN__
  extern void web_frame_ready(void);
  web_frame_ready();
#endif
  SystemSwapBuffers();
}

int initWindow(void) {
  int win_id;
  int flags;
  unsigned char fullscreen = 0;
  /* char buf[20]; */

#ifdef __EMSCRIPTEN__
  setSettingi("width", 2*web_tile_width());
  setSettingi("height", 3*web_tile_height());
#endif
  SystemInitWindow(0, 0, getSettingi("width"), getSettingi("height"));

  if(getSettingi("windowMode") == 0) {
    fullscreen = SYSTEM_FULLSCREEN;
  }

  flags = SYSTEM_RGBA | SYSTEM_DOUBLE | SYSTEM_DEPTH;
  if(getSettingi("bitdepth_32"))
    flags |= SYSTEM_32_BIT;

  if(getSettingi("use_stencil"))
    flags |= SYSTEM_STENCIL;

  SystemInitDisplayMode(flags, fullscreen);

  win_id = SystemCreateWindow("gltron");      

  if (win_id < 0) { 
    if( getSettingi("use_stencil") ) {
      flags &= ~SYSTEM_STENCIL;
      SystemInitDisplayMode(flags, fullscreen);
      win_id = SystemCreateWindow("gltron");      
      if(win_id >= 0) {
	setSettingi("use_stencil", 0);
	goto SKIP;
      }
    }
    printf("[fatal] could not create window...exiting\n");
    exit(1); /* OK: critical, no visual */
  }

 SKIP:

  if(getSettingi("windowMode") == 0 || getSettingi("mouse_warp") == 1) {
    SystemGrabInput();
  } else {
    SystemUngrabInput();
  }

  return win_id;
}

void reshape(int x, int y) {
  if(x < getSettingi("height") || x < getSettingi("width"))
    initGameScreen();
  if(x > getSettingi("width") )
    gScreen->vp_x = (x - getSettingi("width")) / 2;
  if(y > getSettingi("height") )
    gScreen->vp_y = (y - getSettingi("height")) / 2;
  changeDisplay(-1);
}

void shutdownDisplay(Visual *d) {
  deleteTextures(d);
  deleteFonts();
  SystemDestroyWindow(d->win_id);
  // printf("[video] window destroyed\n");
}

void setupDisplay(Visual *d) {
  // fprintf(stderr, "[video] trying to create window\n");
  d->win_id = initWindow();
  // fprintf(stderr, "[video] window created\n");
  // initRenderer();
  // printRendererInfo();
  // printf("win_id is %d\n", d->win_id);
  // fprintf(stderr, "[status] loading art\n");
  loadArt();

  SystemReshapeFunc(reshape);
}

static void loadModels(void) {
	char *path;
	int i;
	/* load recognizer model */
	path = getPath(PATH_DATA, "recognizer.obj");
	if(path != NULL) {
		recognizer = readMeshFromFile(path, TRI_MESH);
		/* old code did normalize & invert normals & rescale to size = 60 */
	} else {
		fprintf(stderr, "fatal: could not load %s - exiting...\n", path);
		exit(1); /* OK: critical, installation corrupt */
	}
	free(path);
 
	/* load recognizer quad model (for recognizer outlines) */
	path = getPath(PATH_DATA, "recognizer_quad.obj");
	if(path != NULL) {
		recognizer_quad = readMeshFromFile(path, QUAD_MESH);
		/* old code did normalize & invert normals & rescale to size = 60 */
	} else {
		fprintf(stderr, "fatal: could not load %s - exiting...\n", path);
		exit(1); /* OK: critical, installation corrupt */
	}
	free(path);

	/* load lightcycle models */
	for(i = 0; i < LC_LOD; i++) {
		path = getPath(PATH_DATA, lc_lod_names[i]);
		if(path != NULL) {
			lightcycle[i] = readMeshFromFile(path, TRI_MESH);
		} else {
			fprintf(stderr, "fatal: could not load model %s - exiting...\n", lc_lod_names[i]);
			exit(1); /* OK: critical, installation corrupt */
		}
	}
	free(path);
}

void initVideoData(void) {
#ifdef __EMSCRIPTEN__
  setSettingi("width", 2*web_tile_width());
  setSettingi("height", 3*web_tile_height());
#endif
  gScreen = (Visual*) malloc(sizeof(Visual));
  gViewportType = getSettingi("display_type"); 
  
	{
		Visual *d = gScreen;
		d->w = getSettingi("width"); 
		d->h = getSettingi("height"); 
		d->vp_x = 0; d->vp_y = 0;
		d->vp_w = d->w; d->vp_h = d->h;
		d->onScreen = -1;
		d->textures = (unsigned int*) malloc(game_textures * sizeof(unsigned int));
	}

	gPlayerVisuals = (PlayerVisual*) malloc(MAX_PLAYERS * sizeof(PlayerVisual));

	loadModels();

  changeDisplay(-1);
}

void initGameScreen(void) {
  Visual *d;
  d = gScreen;
  d->w = getSettingi("width");
  d->h = getSettingi("height"); 
  d->vp_x = 0; d->vp_y = 0;
  d->vp_w = d->w; d->vp_h = d->h;
}


void resetVideoData(void) {
  /* for each player */

  int i;
  for(i = 0; i < game->players; i++) {
		PlayerVisual *pV = gPlayerVisuals + i;
    {
      char name[32];
      sprintf(name, "model_diffuse_%d", i);
			scripting_GetGlobal(name, NULL);
      scripting_GetFloatArrayResult(pV->pColorDiffuse, 4);
      sprintf(name, "model_specular_%d", i);
			scripting_GetGlobal(name, NULL);
      scripting_GetFloatArrayResult(pV->pColorSpecular, 4);
      sprintf(name, "trail_diffuse_%d", i);
			scripting_GetGlobal(name, NULL);
      scripting_GetFloatArrayResult(pV->pColorAlpha, 4);
    }
    /* Team mode: override colors so teammates match */
    if (gSettingsCache.team_mode) {
      float team1_model[4] = { 0.2f, 0.2f, 1.0f, 1.0f };
      float team2_model[4] = { 1.0f, 1.0f, 0.2f, 1.0f };
      float team3_model[4] = { 1.0f, 0.2f, 0.2f, 1.0f }; /* red */
      float team1_trail[4] = { 0.2f, 0.2f, 1.0f, 0.6f };
      float team2_trail[4] = { 1.0f, 1.0f, 0.2f, 0.6f };
      float team3_trail[4] = { 1.0f, 0.2f, 0.2f, 0.6f };
      if (i < 2) {
        memcpy(pV->pColorDiffuse, team1_model, sizeof(team1_model));
        memcpy(pV->pColorSpecular, team1_model, sizeof(team1_model));
        memcpy(pV->pColorAlpha, team1_trail, sizeof(team1_trail));
      } else if (i < 4) {
        memcpy(pV->pColorDiffuse, team2_model, sizeof(team2_model));
        memcpy(pV->pColorSpecular, team2_model, sizeof(team2_model));
        memcpy(pV->pColorAlpha, team2_trail, sizeof(team2_trail));
      } else {
        memcpy(pV->pColorDiffuse, team3_model, sizeof(team3_model));
        memcpy(pV->pColorSpecular, team3_model, sizeof(team3_model));
        memcpy(pV->pColorAlpha, team3_trail, sizeof(team3_trail));
      }
    }
		if(game->player[i].ai->active != AI_NONE) {
			pV->impact_radius = 0.0;
			pV->exp_radius = 0;
		} else {
			pV->exp_radius = EXP_RADIUS_MAX;
		}

  }
}

void initDisplay(Visual *d, int type, int p, int onScreen) {
  int field;
  field = gScreen->vp_w / 32;
  d->h = gScreen->h;
  d->w = gScreen->w;
  d->vp_x = gScreen->vp_x + vp_x[type][p] * field;
  d->vp_y = gScreen->vp_y + vp_y[type][p] * field;
  d->vp_w = vp_w[type][p] * field;
  d->vp_h = vp_h[type][p] * field;
#ifdef __EMSCRIPTEN__
  /* Each rider is sent independently. Do not inherit desktop six-way panes. */
  d->vp_x = (p % 2) * web_tile_width();
  d->vp_y = (p / 2) * web_tile_height();
  d->vp_w = web_tile_width();
  d->vp_h = web_tile_height();
  if (web_local_riders(viewport_content[p]) == 2) d->vp_h /= 2;
  /* Fit each view to this browser's actual screen, including portrait phones.
     Keep the six atlas cells disjoint; camera projection uses these dimensions. */
  { double aspect=web_view_aspect();
    if(aspect>0.1&&aspect<10){
      d->vp_w=(int)fmin(web_tile_width(),web_tile_height()*aspect);
      d->vp_h=(int)fmin(web_tile_height(),web_tile_width()/aspect);
    }
  }
#endif
  d->onScreen = onScreen;
#ifdef __EMSCRIPTEN__
  d->onScreen=onScreen&&web_visible_rider(viewport_content[p]);
#endif
}  

static void defaultViewportPositions(void) {
  viewport_content[0] = 0;
  viewport_content[1] = 1;
  viewport_content[2] = 2;
  viewport_content[3] = 3;
  viewport_content[4] = 4;
  viewport_content[5] = 5;
}


/*
  autoConfigureDisplay - configure viewports so every human player has one
 */
static void autoConfigureDisplay(void) {
  int n_humans = 0;
  int i;
  int vp;

  defaultViewportPositions();

  /* loop thru players and find the humans */
  for (i=0; i < game->players; i++) {
    if (game->player[i].ai->active == AI_HUMAN) {
      viewport_content[n_humans] = i;
      n_humans++;
    }    
  }
 
  switch(n_humans) {
    case 0 :
      /*
         Not sure what the default should be for
         a game without human players. For now 
         just show a single viewport.
       */
      /* fall thru */
    case 1 :
      vp = VP_SINGLE;
      break;
    case 2 :
      vp = VP_SPLIT;
      break;
    case 3:
    case 4:
      defaultViewportPositions();
      vp = VP_FOURWAY;
      break;
    default:
      defaultViewportPositions();
      vp = VP_SIXWAY;
  }  

  updateDisplay(vp);
}

void changeDisplay(int view) {
#ifdef __EMSCRIPTEN__
  defaultViewportPositions();updateDisplay(VP_SIXWAY);return;
#endif

  /* passing -1 to changeDisplay tells it to use the view from settings */
  if (view == -1) {
    view = getSettingi("display_type");
  }
  
  if (view == 3) {
    autoConfigureDisplay(); 
  } else {
    defaultViewportPositions(); 
    updateDisplay(view);
  }

  // displayMessage(TO_STDOUT, "set display to %d", view);
  setSettingi("display_type", view);
}

void updateDisplay(int vpType) {
  int i;

  gViewportType = vpType;

  for (i = 0; i < game->players; i++) {
    gPlayerVisuals[i].display.onScreen = 0;
  }
  for (i = 0; i < vp_max[vpType]; i++) {
       initDisplay(& gPlayerVisuals[ viewport_content[i] ].display, 
		   vpType, i, 1);
  }

}

void Video_Idle(void) { }
