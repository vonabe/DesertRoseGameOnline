#ifdef GL_ES
#define LOWP lowp
#define MED mediump
#define HIGH highp
precision mediump float;
#else
#define MED
#define LOWP
#define HIGH
#endif

#if defined(specularTextureFlag) || defined(specularColorFlag)
#define specularFlag
#endif

#ifdef normalFlag
varying vec3 v_normal;
#endif //normalFlag

#if defined(colorFlag)
varying vec4 v_color;
#endif

#ifdef blendedFlag
varying float v_opacity;
#ifdef alphaTestFlag
varying float v_alphaTest;
#endif //alphaTestFlag
#endif //blendedFlag

#if defined(diffuseTextureFlag) || defined(specularTextureFlag) || defined(emissiveTextureFlag)
#define textureFlag
#endif

#ifdef diffuseTextureFlag
varying MED vec2 v_diffuseUV;
#endif

#ifdef specularTextureFlag
varying MED vec2 v_specularUV;
#endif

#ifdef emissiveTextureFlag
varying MED vec2 v_emissiveUV;
#endif

#ifdef diffuseColorFlag
uniform vec4 u_diffuseColor;
#endif

#ifdef diffuseTextureFlag
uniform sampler2D u_diffuseTexture;
#endif

#ifdef specularColorFlag
uniform vec4 u_specularColor;
#endif

#ifdef specularTextureFlag
uniform sampler2D u_specularTexture;
#endif

#ifdef normalTextureFlag
uniform sampler2D u_normalTexture;
#endif

#ifdef emissiveColorFlag
uniform vec4 u_emissiveColor;
#endif

#ifdef emissiveTextureFlag
uniform sampler2D u_emissiveTexture;
#endif

#ifdef lightingFlag
varying vec3 v_lightDiffuse;

#if	defined(ambientLightFlag) || defined(ambientCubemapFlag) || defined(sphericalHarmonicsFlag)
#define ambientFlag
#endif //ambientFlag

#ifdef specularFlag
varying vec3 v_lightSpecular;
#endif //specularFlag

#ifdef shadowMapFlag
uniform sampler2D u_shadowTexture;
uniform float u_shadowPCFOffset;
varying vec3 v_shadowMapUv;
#define separateAmbientFlag

float getShadowness(vec2 offset)
{
    const vec4 bitShifts = vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0);
    return step(v_shadowMapUv.z, dot(texture2D(u_shadowTexture, v_shadowMapUv.xy + offset), bitShifts));//+(1.0/255.0));
}

float getShadow()
{
	return (//getShadowness(vec2(0,0)) +
			getShadowness(vec2(u_shadowPCFOffset, u_shadowPCFOffset)) +
			getShadowness(vec2(-u_shadowPCFOffset, u_shadowPCFOffset)) +
			getShadowness(vec2(u_shadowPCFOffset, -u_shadowPCFOffset)) +
			getShadowness(vec2(-u_shadowPCFOffset, -u_shadowPCFOffset))) * 0.25;
}
#endif //shadowMapFlag

#if defined(ambientFlag) && defined(separateAmbientFlag)
varying vec3 v_ambientLight;
#endif //separateAmbientFlag

#endif //lightingFlag

#ifdef fogFlag
uniform vec4 u_fogColor;
varying float v_fog;
#endif // fogFlag

varying highp vec3 v_sceneWorld;
varying highp float v_sceneDepth;
uniform highp vec4 u_cameraPosition;
highp float groundHash(highp vec2 p){return fract(sin(dot(mod(p,2048.0),vec2(127.1,311.7)))*43758.5453);}
highp float groundNoise(highp vec2 p){
 highp vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
 return mix(mix(groundHash(i),groundHash(i+vec2(1,0)),f.x),mix(groundHash(i+vec2(0,1)),groundHash(i+vec2(1,1)),f.x),f.y);
}
uniform highp vec4 u_desertCar0;
uniform highp vec4 u_desertCar1;
uniform highp vec4 u_desertCar2;
uniform highp vec4 u_desertCar3;
const highp vec3 desertSun=vec3(.786,.172,.594);
highp vec3 carLocal(highp vec3 p,highp vec4 car){
 highp vec3 d=p-car.xyz;highp float c=cos(car.w),s=sin(car.w);
 return vec3(d.x*c-d.z*s,d.y,d.x*s+d.z*c);
}
// Trace a sunlight ray against an oriented chassis proxy. This creates a directional
// cast shadow on actual uneven receiver geometry, rather than a screen-space blob.
float ellipsoidShadow(highp vec3 o,highp vec3 d,highp vec3 size){
 highp vec3 a=o/size,b=d/size;
 highp float A=dot(b,b),q=max(0.0,-dot(a,b)/A),distance=dot(a+q*b,a+q*b);
 return (1.0-smoothstep(.83,1.15,distance))*step(.005,q);
}
float carShadow(highp vec3 p,highp vec4 car){
 if(length(p.xz-car.xz)>19.0 || p.y>car.y-.17)return 0.0;
 highp vec3 o=carLocal(p,car);
 highp float c=cos(car.w),s=sin(car.w);
 highp vec3 sun=p.x < -2500. ? normalize(vec3(-.75,.24,-.66)) : desertSun;
 highp vec3 d=vec3(sun.x*c-sun.z*s,sun.y,sun.x*s+sun.z*c);
 float body=ellipsoidShadow(o+vec3(0,.11,0),d,vec3(1.02,.52,2.18));
 float cabin=ellipsoidShadow(o-vec3(0,.36,-.22),d,vec3(.75,.38,1.18));
 float wheels=max(max(ellipsoidShadow(o-vec3(.88,-.25,1.3),d,vec3(.16,.36,.36)),ellipsoidShadow(o-vec3(-.88,-.25,1.3),d,vec3(.16,.36,.36))),max(ellipsoidShadow(o-vec3(.88,-.25,-1.3),d,vec3(.16,.36,.36)),ellipsoidShadow(o-vec3(-.88,-.25,-1.3),d,vec3(.16,.36,.36))));
 return max(body,max(cabin,wheels))*.48;
}
uniform highp vec4 u_lamp0,u_lamp1,u_lamp2,u_lamp3;
uniform sampler2D u_headMap;
uniform highp vec4 u_headOriginA,u_headOriginB,u_headRight,u_headUp,u_headForward;
float headVisibility(highp vec3 p,highp vec3 origin,float eye){
 if(u_headForward.w<.5)return 1.;
 highp vec3 d=p-origin;highp float z=dot(d,u_headForward.xyz);
 if(z<.3||z>69.)return 1.;
 highp vec2 uv=vec2(dot(d,u_headRight.xyz),dot(d,u_headUp.xyz))/z*.5+.5;
 if(min(uv.x,uv.y)<.005||max(uv.x,uv.y)>.995)return 1.;
 highp float px=u_headRight.w,depth=z/70.-.0028;
 float shadow=0.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
  highp vec2 local=clamp(uv+vec2(float(x),float(y))*px,vec2(px),vec2(1.-px));
  highp vec2 a=local*.5+vec2(eye*.5,0.);
  highp float sampleDepth=dot(texture2D(u_headMap,a),vec4(1.,1./255.,1./65025.,1./16581375.));
  shadow+=step(sampleDepth,depth);
 }
 return 1.-shadow/9.;
}
float lampSpot(highp vec3 p,highp vec3 n,highp vec3 source,highp vec3 direction){
 highp vec3 ray=p-source;highp float dist=length(ray);if(dist<.22||dist>64.)return 0.;
 ray/=dist;float cone=smoothstep(.924,.989,dot(ray,direction));
 float incident=max(0.,dot(n,-ray));float falloff=1./(1.+dist*dist*.0035);
 return cone*falloff*incident*(1.-smoothstep(42.,64.,dist))*2.2;
}
float headlights(highp vec3 p,highp vec3 n,highp vec4 car,highp vec4 forward){
 if(forward.w<.5||length(p-car.xyz)>66.)return 0.;
 highp vec3 f=normalize(forward.xyz),r=normalize(cross(vec3(0.,1.,0.),f)),u=normalize(cross(f,r));
 float buggy=step(1.5,forward.w),side=mix(.745,.18,buggy),y=mix(-.312,-.16,buggy);
 highp vec3 center=car.xyz+f*1.98+u*y,dir=normalize(f-u*.075);
 return lampSpot(p,n,center+r*side,dir)+lampSpot(p,n,center-r*side,dir);
}
float playerHeadlights(highp vec3 p,highp vec3 n,highp vec4 car,highp vec4 forward){
 if(u_headForward.w<.5)return headlights(p,n,car,forward);
 return lampSpot(p,n,u_headOriginA.xyz,u_headForward.xyz)*headVisibility(p+n*.035,u_headOriginA.xyz,0.)+lampSpot(p,n,u_headOriginB.xyz,u_headForward.xyz)*headVisibility(p+n*.035,u_headOriginB.xyz,1.);
}
uniform sampler2D u_depthMap,u_farDepthMap,u_bakedMap;
uniform highp vec4 u_bakedInfo,u_iceInfo,u_snowCoat,u_airVisual;
uniform highp vec4 u_depthCenter,u_depthRight,u_depthUp,u_depthSun;
uniform highp vec4 u_farDepthCenter,u_farDepthRight,u_farDepthUp,u_farDepthSun;
highp float unpackDepth(vec4 a){return dot(a,vec4(1.,1./255.,1./65025.,1./16581375.));}
// Interpolate the depth comparisons, not the packed depth values.
float pcfBilinear(sampler2D map, highp vec2 uv, highp float z, highp float px){
 highp vec2 t=uv/px-.5, f=fract(t),b=(floor(t)+.5)*px;
 float a=step(unpackDepth(texture2D(map,b)),z),c=step(unpackDepth(texture2D(map,b+vec2(px,0.))),z);
 float d=step(unpackDepth(texture2D(map,b+vec2(0.,px))),z),e=step(unpackDepth(texture2D(map,b+vec2(px))),z);
 return mix(mix(a,c,f.x),mix(d,e,f.x),f.y);
}
float softShadow(sampler2D map, highp vec2 uv, highp float z, highp float px){
 float s=0.;
 for(int y=0;y<2;y++)for(int x=0;x<2;x++){
  highp vec2 o=(vec2(float(x),float(y))-.5)*px*1.6;
  s+=pcfBilinear(map,uv+o,z,px);
 }
 return s*.25;
}
float trueShadow(highp vec3 p){
 highp vec3 d=p-u_depthCenter.xyz;
 highp vec2 uv=vec2(dot(d,u_depthRight.xyz),dot(d,u_depthUp.xyz))*.5+.5;
 highp float z=.5-.5*dot(d,u_depthSun.xyz)-.00025;
 float edge=smoothstep(.025,.16,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
 float sh=0.0,far=0.;
 if(edge>0.&&z>=0.&&z<=1.)sh=softShadow(u_depthMap,uv,z,u_depthRight.w)*.49;
 if(edge<.999){highp vec3 fd=p-u_farDepthCenter.xyz;highp vec2 fuv=vec2(dot(fd,u_farDepthRight.xyz),dot(fd,u_farDepthUp.xyz))*.5+.5;
 highp float fz=.5-.5*dot(fd,u_farDepthSun.xyz)-.00015;float fe=smoothstep(.015,.10,min(min(fuv.x,fuv.y),min(1.-fuv.x,1.-fuv.y)));
 if(fe>0.&&fz>=0.&&fz<=1.)far=softShadow(u_farDepthMap,fuv,fz,u_farDepthRight.w)*.49*fe;
 }
 return mix(far,sh,edge);
}
// Connected blue-ice fissures from a warped cellular distance field.
highp float iceCrack(highp vec2 p){
 highp vec2 base=floor(p),f=fract(p);
 highp float first=10.,second=10.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
   highp vec2 cell=vec2(float(i),float(j)),g=base+cell;
   highp vec2 jitter=vec2(groundHash(g),groundHash(g+vec2(47.2,-19.7)))*.78+.11;
   highp vec2 delta=cell+jitter-f;
   highp float d=dot(delta,delta);
   if(d<first){second=first;first=d;}else if(d<second)second=d;
 }
 return 1.-smoothstep(.012,.065,sqrt(second)-sqrt(first));
}
float roadSection(highp float z,highp float a,highp float b){return smoothstep(a-40.,a+40.,z)*(1.-smoothstep(b-40.,b+40.,z));}
void main() {
 float winterSnow=0.;float winterIce=0.;float winterWheel=0.;
	#if defined(normalFlag)
		vec3 normal = v_normal;
	#endif // normalFlag

	#if defined(diffuseTextureFlag) && defined(diffuseColorFlag) && defined(colorFlag)
		vec4 diffuse = texture2D(u_diffuseTexture, v_diffuseUV) * u_diffuseColor * v_color;
	#elif defined(diffuseTextureFlag) && defined(diffuseColorFlag)
		vec4 diffuse = texture2D(u_diffuseTexture, v_diffuseUV) * u_diffuseColor;
	#elif defined(diffuseTextureFlag) && defined(colorFlag)
		vec4 diffuse = texture2D(u_diffuseTexture, v_diffuseUV) * v_color;
	#elif defined(diffuseTextureFlag)
		vec4 diffuse = texture2D(u_diffuseTexture, v_diffuseUV);
	#elif defined(diffuseColorFlag) && defined(colorFlag)
		vec4 diffuse = u_diffuseColor * v_color;
	#elif defined(diffuseColorFlag)
		vec4 diffuse = u_diffuseColor;
	#elif defined(colorFlag)
		vec4 diffuse = v_color;
	#else
		vec4 diffuse = vec4(1.0);
	#endif

  #if defined(diffuseColorFlag) && !defined(diffuseTextureFlag) && defined(normalFlag)
    highp vec2 p=v_sceneWorld.xz;
    float nearDetail=1.0-smoothstep(12.0,90.0,v_sceneDepth);
    // Winter materials are deliberately unique terrain markers. Other white
    // objects, vehicle paint and decorative snow caps retain their own materials.
    if(p.x < -2500.0){
      float fresh=1.-step(.008,distance(u_diffuseColor.rgb,vec3(.91,.94,.98)));
      float packedSnow=1.-step(.008,distance(u_diffuseColor.rgb,vec3(.67,.74,.83)));
      #ifdef colorFlag
        packedSnow=max(packedSnow,fresh*smoothstep(.04,.96,1.-v_color.r));
      #endif
      winterSnow=max(fresh,packedSnow);
      winterIce=1.-step(.015,distance(u_diffuseColor.rgb,vec3(.36,.58,.73)));
      float roadside=100.,routeMask=0.;
      #ifdef colorFlag
        roadside=(v_color.g-.5)*44.;
        routeMask=v_color.b;
      #endif
      if(winterSnow>.5){
        float macro=groundNoise(p*.027)*.55+groundNoise(p*.128)*.45;
        float drift=groundNoise(p*.32)*.65+groundNoise(p*1.7)*.35;
        float grains=.5;
        if(nearDetail>.001)grains=groundNoise(p*18.)*.68+groundNoise(p*37.)*.32;
        // Wind-brushed, subtly uneven snow with frosty blue shadows and
        // rocky/moss-brown flecks exposed on wind-scoured slopes and low meadows.
        float wind=groundNoise(vec2(p.x*.21+p.y*.055,p.y*.046));
        float thaw=groundNoise(p*.012)*.63+macro*.37;
        vec3 clean=mix(vec3(.66,.75,.84),vec3(.99,.98,.955),smoothstep(.10,.86,macro));
        clean*=.88+.16*wind+.10*drift+.08*grains*nearDetail;
        float rock=(1.-smoothstep(.42,.77,v_normal.y))*smoothstep(.26,.65,macro);
        float exposed=smoothstep(.70,.90,thaw)*smoothstep(.44,.72,drift)*(1.-smoothstep(135.,240.,v_sceneWorld.y))*.74;
        vec3 stone=mix(vec3(.32,.33,.32),vec3(.55,.53,.49),groundNoise(p*.21));
        stone*=.86+.12*sin(v_sceneWorld.y*.43+4.*groundNoise(p*.10));
        clean=mix(clean,stone,max(rock*.90,exposed)*(1.-packedSnow));
        // Two pairs of worn tyre lines follow the actual curved road;
        // irregular powder between them, with snow blowing in from the sides.
        float d=abs(roadside),jitter=(wind-.5)*.24;
        float tyre=1.-smoothstep(.30,.73,min(abs(d-1.10-jitter),abs(d-3.36+jitter)));
        tyre*=routeMask*(1.-smoothstep(65.,220.,v_sceneDepth));
        float powder=smoothstep(.35,.68,macro*.48+drift*.52);
        float shoulder=smoothstep(5.2,9.0,d+(wind-.5)*1.3)*routeMask;
        vec3 dark=mix(vec3(.42,.46,.50),vec3(.65,.68,.71),macro);
        dark*=.90+.13*drift+.18*grains*nearDetail;
        vec3 frostColor=mix(vec3(.57,.65,.71),vec3(.85,.89,.92),macro);
        vec3 pressed=mix(dark,frostColor,clamp(.29+.48*powder+.26*shoulder-.47*tyre,0.,1.));
        diffuse.rgb=mix(clean,pressed,packedSnow);
        // Photo-scanned 2K snow tile with tangent normal microstructure. Very
        // close to the vehicle use the real material; distant surfaces retain
        // the cheap world-space macro shader. Both tiles share a 4K atlas.
        if(u_iceInfo.w>.5&&v_sceneDepth<120.){
          highp vec2 uv=fract(p*.38);uv=vec2(.5+(.001+uv.x*.998)*.5,.001+uv.y*.998);
          highp vec2 uv2=fract(mat2(.80,.60,-.60,.80)*p*.173+vec2(.37,.67));uv2=vec2(.5+(.001+uv2.x*.998)*.5,.001+uv2.y*.998);
          vec3 aSnow=texture2D(u_bakedMap,uv).rgb,bSnow=texture2D(u_bakedMap,uv2).rgb;
          float mixMask=smoothstep(.22,.78,groundNoise(p*.075));
          float texLight=mix(aSnow.r,bSnow.r,mixMask);
          float detailFade=1.-smoothstep(20.,120.,v_sceneDepth);
          diffuse.rgb*=mix(1.,.90+.13*texLight,detailFade*(.80+.20*packedSnow));
          vec2 bump=mix(aSnow.gb*2.-1.,mat2(.80,-.60,.60,.80)*(bSnow.gb*2.-1.),mixMask)*.42*detailFade;
          normal=normalize(normal+vec3(bump.x,0.,bump.y));
          diffuse.rgb*=mix(1.,.82+.24*max(0.,dot(normal,normalize(vec3(-.75,.42,-.66)))),detailFade);
        }
      }else if(winterIce>.5){
        highp vec2 lake=(p-vec2(-5850.,1350.))/vec2(1050.,1600.);
        float edge=smoothstep(.83,1.005,length(lake));
        float flow=groundNoise(p*.026)*.58+groundNoise(p*.16)*.42;
        vec3 blue=mix(vec3(.18,.37,.52),vec3(.58,.78,.85),flow);
        float fissure=0.;
        if(v_sceneDepth<180.){
          highp vec2 w=p*.085+vec2(groundNoise(p*.14),groundNoise(p*.14+31.))*1.15;
          fissure=iceCrack(w)*(1.-smoothstep(70.,180.,v_sceneDepth));
          float shallow=groundNoise(p*1.3)*.65+groundNoise(p*3.4)*.35;
          blue*=.9+.15*shallow;
        }
        blue=mix(blue,vec3(.76,.88,.92),fissure*.53);
        float frost=smoothstep(.60,.81,groundNoise(p*.22)*.65+groundNoise(p*.045)*.35);
        float scuffed=routeMask*(1.-smoothstep(5.,10.,abs(roadside)))*(.23+.30*frost);
        if(u_iceInfo.w>.5){
          highp vec2 uv=fract(p*.095);uv=vec2((.001+uv.x*.998)*.5,.001+uv.y*.998);vec3 surface=texture2D(u_bakedMap,uv).rgb;
          float detailFade=1.-smoothstep(80.,400.,v_sceneDepth);
          vec3 crystalline=mix(vec3(.13,.25,.35),vec3(.80,.91,.96),smoothstep(.03,.91,surface.r));
          blue=mix(blue,crystalline,.82*detailFade);
          vec2 bump=(surface.gb*2.-1.)*.85*detailFade;
          normal=normalize(normal+vec3(bump.x,0.,bump.y));
          blue*=.75+.39*max(0.,dot(normal,normalize(vec3(-.75,.42,-.66))));
        }
        diffuse.rgb=mix(blue,vec3(.84,.90,.96),max(max(frost*.40,edge*.85),scuffed));
      }
    }
    if(p.x>1500.0 && distance(diffuse.rgb,vec3(.71,.49,.28))<.035){
      float large=groundNoise(p*.026)*.65+groundNoise(p*.18)*.35;
      float stony=smoothstep(.55,.78,large);
      vec3 sand=mix(vec3(.69,.46,.24),vec3(.87,.64,.38),large);
      if(v_sceneDepth<90.0){
       float wave=sin(p.x*11.0+p.y*5.0+7.0*groundNoise(p*.3));
       float grains=groundNoise(p*29.0)*.62+groundNoise(p*63.0)*.38;
       sand*=.91+.065*(.5+.5*wave)*nearDetail+.13*grains*nearDetail;
       float pebbles=smoothstep(.72,.91,groundNoise(p*6.4))*stony;
       sand=mix(sand,vec3(.39,.29,.19),pebbles*.18*nearDetail);
      }
      // Hard road gives the course rhythm. The same zone function selects Jolt friction.
      highp float c=2450.0+185.0*sin(p.y*.00265)+115.0*sin(p.y*.0061)+45.0*sin(p.y*.0125);
      float za=max(max(roadSection(p.y,-150.,680.),roadSection(p.y,1790.,2370.)),max(roadSection(p.y,3480.,4540.),roadSection(p.y,7540.,8510.)));
      float zb=max(roadSection(p.y,650.,1550.),max(roadSection(p.y,5250.,6320.),roadSection(p.y,9750.,10800.)));
      float da=abs(p.x-c),db=abs(p.x-c-440.),road=max(za*(1.-smoothstep(6.7,8.4,da)),zb*(1.-smoothstep(6.7,8.4,db)));
      float side=za>zb?da:db;
      float grain=v_sceneDepth<90.?groundNoise(p*21.):.5;
      vec3 asphalt=vec3(.30,.29,.26)*(.82+.21*large+.20*grain);
      float dash=(1.-smoothstep(.10,.18,side))*(1.-smoothstep(.38,.47,fract(p.y*.10)));
      float edge=(1.-smoothstep(.06,.17,abs(side-6.0)));
      asphalt=mix(asphalt,vec3(.83,.78,.62),max(dash,edge)*.6);
      float cliff=1.-smoothstep(.36,.78,v_normal.y);
      vec3 cliffColor=mix(vec3(.39,.27,.15),vec3(.64,.43,.27),large);
      cliffColor*=.86+.18*sin(v_sceneWorld.y*.95+groundNoise(p*.13)*4.0);
      float lowPatch=smoothstep(.57,.78,groundNoise(p*.018)*.65+groundNoise(p*.085)*.35)*smoothstep(.76,.97,v_normal.y);
      float green=lowPatch*(1.-smoothstep(80.,160.,min(da,db)))*(1.-road);
      vec3 dryPlants=mix(vec3(.39,.40,.16),vec3(.27,.34,.11),groundNoise(p*.22))*(.87+.20*groundNoise(p*2.7));
      float oasis=length(vec2((p.x-c-20.)/58.,(p.y-740.)/53.));
      float lush=(1.-smoothstep(1.05,1.52,oasis))*smoothstep(.76,.98,v_normal.y);
      vec3 wet=mix(vec3(.23,.18,.11),vec3(.39,.30,.15),large);
      vec3 oasisGreen=mix(vec3(.17,.28,.09),vec3(.35,.38,.14),groundNoise(p*.31));
      sand=mix(sand,dryPlants,green*.68);
      sand=mix(sand,mix(wet,oasisGreen,smoothstep(.86,1.09,oasis)),lush*.90);
      diffuse.rgb=mix(mix(sand,cliffColor,cliff),asphalt,road);
    }
    if(v_normal.y>.65){
      if(distance(diffuse.rgb,vec3(.31,.43,.22))<.035 || distance(diffuse.rgb,vec3(.27,.39,.19))<.025 || distance(diffuse.rgb,vec3(.28,.42,.19))<.022){
        float macro=groundNoise(p*.065)*.60+groundNoise(p*.24)*.40;
        float blade=groundNoise(p*3.1)*.52+groundNoise(p*17.0)*.32+groundNoise(p*42.0)*.16;
        vec3 dry=vec3(.30,.33,.13),green=vec3(.13,.25,.085);
        diffuse.rgb=mix(green,dry,smoothstep(.22,.82,macro))*(.86+.30*blade*nearDetail);
        diffuse.rgb+=vec3(.04,.05,.015)*smoothstep(.72,.90,blade)*nearDetail;
      }else if(distance(diffuse.rgb,vec3(.19,.205,.215))<.025 || distance(diffuse.rgb,vec3(.18,.20,.22))<.025){
        float coarse=groundNoise(p*1.7),fine=groundNoise(p*28.0),aggregate=groundNoise(p*73.0);
        float cracks=smoothstep(.46,.51,abs(groundNoise(p*.6)-.5))*.09;
        diffuse.rgb*=.88+.14*coarse+.24*fine*nearDetail+.20*aggregate*nearDetail-cracks;
        diffuse.rgb+=vec3(.015,.014,.013)*groundNoise(p*.08);
      }
    }
    if(v_sceneWorld.y>.9 && diffuse.g>diffuse.r*1.35 && diffuse.g>diffuse.b*1.45 && diffuse.g<.49){
      highp vec2 foliage=p+vec2(v_sceneWorld.y*1.73,v_sceneWorld.y*2.39);
      float leaves=groundNoise(foliage*11.0)*.62+groundNoise(foliage*35.0)*.38;
      float shade=groundNoise(foliage*2.6);
      diffuse.rgb*=.64+.47*shade+.36*leaves;
      diffuse.rgb+=vec3(.039,.052,.009)*smoothstep(.64,.83,leaves);
    }
    // Weathered concrete barriers, subtly panelled instead of a flat gray strip.
    if(v_sceneWorld.y>.12 && abs(v_normal.y)<.55 && diffuse.r>.34 && diffuse.r<.47 && diffuse.g>diffuse.r && diffuse.b>diffuse.g){
      float along=abs(v_normal.x)>.6?v_sceneWorld.z:v_sceneWorld.x;
      float seam=1.0-smoothstep(.012,.035,abs(fract(along*.2+.5)-.5));
      diffuse.rgb*=.86+.22*groundNoise(vec2(along,v_sceneWorld.y)*4.0)-seam*.17;
    }
  #endif
  #if defined(diffuseColorFlag)
    if(u_iceInfo.w>.5){
      float tyre=1.-step(.004,distance(u_diffuseColor.rgb,vec3(.93,.96,.985)));
      float rim=1.-step(.004,distance(u_diffuseColor.rgb,vec3(.80,.84,.88)));
      winterWheel=max(tyre,rim);
      if(tyre>.5){
        float tread=1.;
        #ifdef diffuseTextureFlag
          tread=dot(texture2D(u_diffuseTexture,v_diffuseUV).rgb,vec3(.299,.587,.114));
        #endif
        diffuse.rgb=vec3(.92,.95,.98)*(.80+.20*smoothstep(.02,.42,tread));
      }else if(rim>.5){diffuse.rgb=vec3(.80,.84,.88);}
    }
  #endif
  #ifdef normalFlag
  if(u_iceInfo.w>.5&&winterSnow<.5&&winterIce<.5&&winterWheel<.5){
    float coat=0.;
    for(int i=0;i<4;i++){highp vec4 car=i==0?u_desertCar0:i==1?u_desertCar1:i==2?u_desertCar2:u_desertCar3;
      float amount=i==0?u_snowCoat.x:i==1?u_snowCoat.y:i==2?u_snowCoat.z:u_snowCoat.w;
      highp vec3 l=carLocal(v_sceneWorld,car);
      if(amount>.01&&abs(l.x)<1.32&&abs(l.z)<2.35&&l.y>-.58&&l.y<1.58){
        float patch=groundNoise(l.xz*4.8+vec2(l.y*2.7,l.y*4.1))*.58+groundNoise(l.xz*18.0+vec2(l.y*7.3,l.y*11.))*.42;
        float top=smoothstep(.22,.80,v_normal.y),lower=(1.-smoothstep(-.36,.40,l.y))*.73;
        coat=max(coat,amount*max(top*.67,lower)*smoothstep(.26,.72,patch));
      }
    }
    diffuse.rgb=mix(diffuse.rgb,vec3(.85,.91,.96),coat);
  }
  #endif
	#if defined(emissiveTextureFlag) && defined(emissiveColorFlag)
		vec4 emissive = texture2D(u_emissiveTexture, v_emissiveUV) * u_emissiveColor;
	#elif defined(emissiveTextureFlag)
		vec4 emissive = texture2D(u_emissiveTexture, v_emissiveUV);
	#elif defined(emissiveColorFlag)
		vec4 emissive = u_emissiveColor;
	#else
		vec4 emissive = vec4(0.0);
	#endif

	#if (!defined(lightingFlag))
		gl_FragColor.rgb = diffuse.rgb + emissive.rgb;
	#elif (!defined(specularFlag))
		#if defined(ambientFlag) && defined(separateAmbientFlag)
			#ifdef shadowMapFlag
				gl_FragColor.rgb = (diffuse.rgb * (v_ambientLight + getShadow() * v_lightDiffuse)) + emissive.rgb;
				//gl_FragColor.rgb = texture2D(u_shadowTexture, v_shadowMapUv.xy);
			#else
				gl_FragColor.rgb = (diffuse.rgb * (v_ambientLight + v_lightDiffuse)) + emissive.rgb;
			#endif //shadowMapFlag
		#else
			#ifdef shadowMapFlag
				gl_FragColor.rgb = getShadow() * (diffuse.rgb * v_lightDiffuse) + emissive.rgb;
			#else
				gl_FragColor.rgb = (diffuse.rgb * v_lightDiffuse) + emissive.rgb;
			#endif //shadowMapFlag
		#endif
	#else
		#if defined(specularTextureFlag) && defined(specularColorFlag)
			vec3 specular = texture2D(u_specularTexture, v_specularUV).rgb * u_specularColor.rgb * v_lightSpecular;
		#elif defined(specularTextureFlag)
			vec3 specular = texture2D(u_specularTexture, v_specularUV).rgb * v_lightSpecular;
		#elif defined(specularColorFlag)
			vec3 specular = u_specularColor.rgb * v_lightSpecular;
		#else
			vec3 specular = v_lightSpecular;
		#endif

		#if defined(ambientFlag) && defined(separateAmbientFlag)
			#ifdef shadowMapFlag
			gl_FragColor.rgb = (diffuse.rgb * (getShadow() * v_lightDiffuse + v_ambientLight)) + specular + emissive.rgb;
				//gl_FragColor.rgb = texture2D(u_shadowTexture, v_shadowMapUv.xy);
			#else
				gl_FragColor.rgb = (diffuse.rgb * (v_lightDiffuse + v_ambientLight)) + specular + emissive.rgb;
			#endif //shadowMapFlag
		#else
			#ifdef shadowMapFlag
				gl_FragColor.rgb = getShadow() * ((diffuse.rgb * v_lightDiffuse) + specular) + emissive.rgb;
			#else
				gl_FragColor.rgb = (diffuse.rgb * v_lightDiffuse) + specular + emissive.rgb;
			#endif //shadowMapFlag
		#endif
	#endif //lightingFlag

   if(v_sceneWorld.x>1500.0){
      float shadow=u_depthCenter.w>.5?trueShadow(v_sceneWorld):max(max(carShadow(v_sceneWorld,u_desertCar0),carShadow(v_sceneWorld,u_desertCar1)),max(carShadow(v_sceneWorld,u_desertCar2),carShadow(v_sceneWorld,u_desertCar3)));
      highp vec2 buv=(v_sceneWorld.xz-vec2(1550.,-500.))/vec2(1800.,13000.);
      float baked=0.;if(u_bakedInfo.w>.5&&buv.x>=0.&&buv.x<=1.&&buv.y>=0.&&buv.y<=1.){highp vec2 texel=vec2(1./2048.,1./8192.);float b=texture2D(u_bakedMap,buv).r*.4;
        b+=(texture2D(u_bakedMap,buv+vec2(texel.x,0.)).r+texture2D(u_bakedMap,buv-vec2(texel.x,0.)).r+texture2D(u_bakedMap,buv+vec2(0.,texel.y)).r+texture2D(u_bakedMap,buv-vec2(0.,texel.y)).r)*.15;
        baked=b*.39; }
      gl_FragColor.rgb*=1.0-max(shadow,baked);
   }else if(v_sceneWorld.x < -2500.0 && (winterSnow>.5||winterIce>.5)){
      float winterCarShadow=u_depthCenter.w>.5?trueShadow(v_sceneWorld):max(max(carShadow(v_sceneWorld,u_desertCar0),carShadow(v_sceneWorld,u_desertCar1)),max(carShadow(v_sceneWorld,u_desertCar2),carShadow(v_sceneWorld,u_desertCar3)));
      highp vec2 buv=(v_sceneWorld.xz-vec2(-11264.,-4864.))/vec2(8192.,9728.);
      float baked=0.;if(u_iceInfo.z>.5&&buv.x>=0.&&buv.x<=1.&&buv.y>=0.&&buv.y<=1.){
        baked=texture2D(u_headMap,buv).r*.52*smoothstep(24.,65.,v_sceneDepth);
      }
      gl_FragColor.rgb*=1.-max(winterCarShadow*.82,baked);
   }
   #ifdef normalFlag
      highp vec3 n=normalize(normal);
      float lamp=playerHeadlights(v_sceneWorld,n,u_desertCar0,u_lamp0)+headlights(v_sceneWorld,n,u_desertCar1,u_lamp1)+headlights(v_sceneWorld,n,u_desertCar2,u_lamp2)+headlights(v_sceneWorld,n,u_desertCar3,u_lamp3);
      gl_FragColor.rgb+=diffuse.rgb*vec3(1.0,.95,.83)*min(1.1,lamp);
      // Stable, world-space glints on snow crystals. Fade with distance to
      // avoid subpixel flicker and emphasize real headlamp illumination.
      if(winterSnow>.5||winterIce>.5){
        highp vec2 crystal=v_sceneWorld.xz*26.;
        highp vec2 cell=floor(crystal),local=fract(crystal)-.5;
        float crystalMask=step(.978,groundHash(cell));
        float source=crystalMask*(1.-smoothstep(.07,.31,length(local)));
        float glint=source*(1.-smoothstep(9.,42.,v_sceneDepth));
        gl_FragColor.rgb+=vec3(.87,.95,1.)*glint*(.13+3.1*min(1.,lamp))*winterSnow;
        // A broad cold reflection on ice and a tighter headlight highlight.
        if(winterIce>.5){
          highp vec3 toEye=normalize(u_cameraPosition.xyz-v_sceneWorld);
          float fresnel=.025+.73*pow(1.-clamp(dot(n,toEye),0.,1.),5.);
          float polish=.32+.58*groundNoise(v_sceneWorld.xz*.18);
          highp vec3 reflected=reflect(-toEye,n);
          vec3 skyIce=mix(vec3(.58,.70,.80),vec3(.18,.30,.48),smoothstep(.05,.75,reflected.y));
          float warmth=pow(max(0.,dot(normalize(vec3(-.75,.12,-.66)),reflected)),8.);
          skyIce=mix(skyIce,vec3(.83,.68,.59),warmth*.5);
          gl_FragColor.rgb=mix(gl_FragColor.rgb,skyIce,fresnel*polish);
          gl_FragColor.rgb+=vec3(.29,.50,.66)*polish*.42*min(lamp,1.5);
          gl_FragColor.rgb+=vec3(.80,.92,1.)*glint*.65*min(lamp,1.);
        }
      }
   #endif
   // Cool atmospheric distance haze and contrast, avoiding flat saturated colors.
   float haze=smoothstep(95.0,550.0,v_sceneDepth)*.70;
   if(v_sceneWorld.x>1500.0){float desertHaze=smoothstep(160.0,2100.0,v_sceneDepth)*.80;gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.88,.63,.44),desertHaze);}
   else if(v_sceneWorld.x < -2500.0){float winterHaze=(1.-exp(-max(0.,v_sceneDepth-32.)*.0027))*.91;gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.68,.76,.83),winterHaze*(1.-.72*u_airVisual.w));}
   else gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.54,.65,.73),haze);
	#ifdef fogFlag
		gl_FragColor.rgb = mix(gl_FragColor.rgb, u_fogColor.rgb, v_fog);
	#endif // end fogFlag

	#ifdef blendedFlag
		gl_FragColor.a = diffuse.a * v_opacity;
		#ifdef alphaTestFlag
			if (gl_FragColor.a <= v_alphaTest)
				discard;
		#endif
	#else
		gl_FragColor.a = 1.0;
	#endif

}
