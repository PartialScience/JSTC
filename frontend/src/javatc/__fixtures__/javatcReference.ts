/**
 * Reference data produced by JavaTC's own code, for checking that JSTC reads
 * and writes its files the way JavaTC does.
 *
 * The load-file texts are the output of JavaTC 13.6's save routine
 * (`newloaddata`) for a form filled with the stated inputs. The geometry
 * beside each one is what JavaTC's object installers (`install_toroid`,
 * `install_sphere`, `install_disc`, `install_cylinder`) passed to its
 * field solver for those inputs, in metres. The ring-toroid cases are the
 * toroids JavaTC 3D 1.8's `RingToroid` routine installed.
 *
 * Fields of features JSTC does not model were left at zero when generating
 * the files, so JSTC's own serializer can be compared against them verbatim.
 */

export type InstalledObject =
  | {
      type: 'toroid';
      innerRadius: number;
      outerRadius: number;
      height: number;
      connection: 'topload' | 'ground';
    }
  | {
      type: 'sphere';
      horizontalRadius: number;
      verticalRadius: number;
      height: number;
      connection: 'topload' | 'ground';
    }
  | {
      type: 'disc';
      innerRadius: number;
      outerRadius: number;
      height: number;
      connection: 'topload' | 'ground';
    }
  | {
      type: 'cylinder';
      radius: number;
      bottomHeight: number;
      topHeight: number;
      connection: 'topload' | 'ground';
    };

export interface InstalledRing {
  centerRadius: number;
  tubeRadius: number;
  centerHeight: number;
  connection: 'topload' | 'ground';
}

/** JavaTC's built-in demo coil (inches): AWG secondary, round primary, a
 *  toroid and a disc. */
export const DEMO_FILE = `units=0,
ambient=0,
s_ws=0,
s_Al=0,
p_ws=1,
p_Al=0,
p_ribbon=0,
temp=68,
g_radius=100,
w_radius=100,
ceil_height=150,
s_radius1=2.26925,
s_radius2=2.26925,
s_height1=23,
s_height2=44.8085,
s_turn=895,
s_wd=24,
p_radius1=3.75,
p_radius2=7.969,
p_height1=23,
p_height2=23,
p_turn=8.438,
p_wd=0.25,
p_vwidth=1,
p_rthick=0.1,
Cp_uF=0.0188,
Lead_Length=30,
Lead_Diameter=0.2,
desired_k=0,
t.inner=6.25,
t.outer=21,
t.height=48.8085,
TT=true,
TG=false,
d.inner=0,
d.outer=8.25,
d.height=48.8085,
DT=true,
DG=false,
x_Vin=0,
x_Vout=0,
x_Iout=0,
x_Hz=0,
x_Vadjust=0,
x_ballast=0,
rsg_ELS=0,
rsg_ELR=0,
rsg_rpm=0,
rsg_disc_D=0,
rsg_ELR_D=0,
rsg_ELS_D=0,
stat_EL=0,
stat_EL_D=0,
stat_gap=0,
SPE=true,
RGE=false
`;

export const DEMO_INSTALLED: InstalledObject[] = [
  {
    type: 'toroid',
    innerRadius: 0.10795,
    outerRadius: 0.2667,
    height: 1.2397359,
    connection: 'topload',
  },
  {
    type: 'disc',
    innerRadius: 0,
    outerRadius: 0.104775,
    height: 1.2397359,
    connection: 'topload',
  },
];

/** A centimetre file exercising every field: conical aluminum secondary
 *  sized by diameter, AWG-sized aluminum ribbon primary, two toroids (one
 *  grounded), a sphere, a spheroid, two discs (one grounded) and a grounded
 *  cylinder, with a floor wider than the wall. */
export const EVERYTHING_FILE = `units=1,
ambient=1,
s_ws=1,
s_Al=1,
p_ws=0,
p_Al=1,
p_ribbon=1,
temp=20,
g_radius=300,
w_radius=250,
ceil_height=400,
s_radius1=8,
s_radius2=6,
s_height1=50,
s_height2=110,
s_turn=1200.5,
s_wd=0.045,
p_radius1=12,
p_radius2=25,
p_height1=48,
p_height2=55,
p_turn=9.25,
p_wd=6,
p_vwidth=2.5,
p_rthick=0.15,
Cp_uF=0.05,
Lead_Length=80,
Lead_Diameter=0.6,
desired_k=0,
t.inner=10,
t.outer=45,
t.height=125,
TT=true,
TG=false,
t.inner=3.3333,
t.outer=60.1235,
t.height=30,
TT=false,
TG=true,
sp.horz=20,
sp.vert=20,
sp.height=150,
ST=true,
SG=false,
sp.horz=14,
sp.vert=9,
sp.height=170,
ST=true,
SG=false,
d.inner=5,
d.outer=30,
d.height=120,
DT=true,
DG=false,
d.inner=0,
d.outer=90,
d.height=10,
DT=false,
DG=true,
c.radius=18,
c.height1=60,
c.height2=100,
CT=false,
CG=true,
x_Vin=0,
x_Vout=0,
x_Iout=0,
x_Hz=0,
x_Vadjust=0,
x_ballast=0,
rsg_ELS=0,
rsg_ELR=0,
rsg_rpm=0,
rsg_disc_D=0,
rsg_ELR_D=0,
rsg_ELS_D=0,
stat_EL=0,
stat_EL_D=0,
stat_gap=0,
SPE=true,
RGE=false
`;

export const EVERYTHING_INSTALLED: InstalledObject[] = [
  {
    type: 'toroid',
    innerRadius: 0.125,
    outerRadius: 0.225,
    height: 1.25,
    connection: 'topload',
  },
  {
    type: 'toroid',
    innerRadius: 0.2672845,
    outerRadius: 0.3006175,
    height: 0.3,
    connection: 'ground',
  },
  {
    type: 'sphere',
    horizontalRadius: 0.1,
    verticalRadius: 0.1,
    height: 1.5,
    connection: 'topload',
  },
  {
    type: 'sphere',
    horizontalRadius: 0.07,
    verticalRadius: 0.045,
    height: 1.7,
    connection: 'topload',
  },
  {
    type: 'disc',
    innerRadius: 0.025,
    outerRadius: 0.15,
    height: 1.2,
    connection: 'topload',
  },
  {
    type: 'disc',
    innerRadius: 0,
    outerRadius: 0.45,
    height: 0.1,
    connection: 'ground',
  },
  {
    type: 'cylinder',
    radius: 0.09,
    bottomHeight: 0.6,
    topHeight: 1,
    connection: 'ground',
  },
];

/** Ring toroid, inches: ring diameter 0.5, group major 20, group minor 6,
 *  5 rings from 90 to 270 degrees, group height 40, topload. */
export const RING_SYMMETRIC: InstalledRing[] = [
  {
    centerRadius: 0.20955,
    tubeRadius: 0.00635,
    centerHeight: 1.0819892,
    connection: 'topload',
  },
  {
    centerRadius: 0.2374392,
    tubeRadius: 0.00635,
    centerHeight: 1.0541,
    connection: 'topload',
  },
  {
    centerRadius: 0.24765,
    tubeRadius: 0.00635,
    centerHeight: 1.016,
    connection: 'topload',
  },
  {
    centerRadius: 0.2374392,
    tubeRadius: 0.00635,
    centerHeight: 0.9779,
    connection: 'topload',
  },
  {
    centerRadius: 0.20955,
    tubeRadius: 0.00635,
    centerHeight: 0.9500108,
    connection: 'topload',
  },
];

/** Ring toroid, inches: ring diameter 0.75, group major 30, group minor 8,
 *  4 rings from 30 to 200 degrees, group height 55.5, grounded. */
export const RING_ASYMMETRIC: InstalledRing[] = [
  {
    centerRadius: 0.3684524,
    tubeRadius: 0.009525,
    centerHeight: 1.501013,
    connection: 'ground',
  },
  {
    centerRadius: 0.3378581,
    tubeRadius: 0.009525,
    centerHeight: 1.5103094,
    connection: 'ground',
  },
  {
    centerRadius: 0.2840101,
    tubeRadius: 0.009525,
    centerHeight: 1.4852142,
    connection: 'ground',
  },
  {
    centerRadius: 0.2253361,
    tubeRadius: 0.009525,
    centerHeight: 1.4342872,
    connection: 'ground',
  },
];

/** Ring toroid, centimetres: ring diameter 1.2, group major 50, group minor
 *  15, 3 rings from 90 to 270 degrees, group height 100, topload. */
export const RING_CENTIMETRES: InstalledRing[] = [
  {
    centerRadius: 0.222035,
    tubeRadius: 0.006,
    centerHeight: 1.05303,
    connection: 'topload',
  },
  {
    centerRadius: 0.244,
    tubeRadius: 0.006,
    centerHeight: 1,
    connection: 'topload',
  },
  {
    centerRadius: 0.222035,
    tubeRadius: 0.006,
    centerHeight: 0.94697,
    connection: 'topload',
  },
];

/** The demo coil as the load SCRIPT older JavaTC builds saved (the output of
 *  its `newdata` routine): the same inputs as DEMO_FILE. */
export const DEMO_SCRIPT = `function loadDemo(form) {
Clear(form);
z = 0; if(z==0){form.units.selectedIndex=0; inches=true;}
if(z==1){form.units.selectedIndex=1; cm=true;}
z = 0; if(z==0){form.ambient.selectedIndex=0; fahrenheit=true;}
if(z==1){form.ambient.selectedIndex=1; centigrade=true;}
GetUnits(form);
z = 0; if(z==1){form.s_ws.checked=true;form.s_awg.checked=false;}
if(z==0){form.s_ws.checked=false;form.s_awg.checked=true;}
z = 0; if(z==1){form.s_Al.checked=true;form.s_Cu.checked=false;}
if(z==0){form.s_Al.checked=false;form.s_Cu.checked=true;}
z = 1; if(z==1){form.p_ws.checked=true;form.p_awg.checked=false;}
if(z==0){form.p_ws.checked=false;form.p_awg.checked=true;}
z = 0; if(z==1){form.p_Al.checked=true;form.p_Cu.checked=false;}
if(z==0){form.p_Al.checked=false;form.p_Cu.checked=true;}

z = 0; if(z==1){form.p_ribbon.checked=true;form.p_round.checked=false;}
if(z==0){form.p_ribbon.checked=false;form.p_round.checked=true;}

z = 68; {eval(z); temp = z; form.temp.value = temp;}// ambient temperature
z = 100; {eval(z); g_radius = z; form.g_radius.value = g_radius;}
z = 100; {eval(z); w_radius = z; form.w_radius.value = w_radius;}
z = 150; {eval(z); ceil_height = z; form.ceil_height.value = ceil_height;}
z = 2.26925; {eval(z); s_radius1 = z; form.s_radius1.value = s_radius1;}
z = 2.26925; {eval(z); s_radius2 = z; form.s_radius2.value = s_radius2;}
z = 23; {eval(z); s_height1 = z; form.s_height1.value = s_height1;}
z = 44.8085; {eval(z); s_height2 = z; form.s_height2.value = s_height2;}
z = 895; {eval(z); s_turn = z; form.s_turn.value = s_turn;}
z = 24; {eval(z); s_wd = z; form.s_wd.value = s_wd;}
z = 3.75; {eval(z); p_radius1 = z; form.p_radius1.value = p_radius1;}
z = 7.969; {eval(z); p_radius2 = z; form.p_radius2.value = p_radius2;}
z = 23; {eval(z); p_height1 = z; form.p_height1.value = p_height1;}
z = 23; {eval(z); p_height2 = z; form.p_height2.value = p_height2;}
z = 8.438; {eval(z); p_turn = z; form.p_turn.value = p_turn;}
z = 0.25; {eval(z); p_wd = z; form.p_wd.value = p_wd;}
z = 1; {eval(z); p_vwidth = z; form.p_vwidth.value = p_vwidth;}
z = 0.1; {eval(z); p_rthick = z; form.p_rthick.value = p_rthick;}
z = 0.0188; {eval(z); Cp_uF = z; form.Cp_uF.value = Cp_uF;}
z = 30; {eval(z); Lead_Length = z; form.Lead_Length.value = Lead_Length;}
z = 0.2; {eval(z); Lead_Diameter = z; form.Lead_Diameter.value = Lead_Diameter;}
z = 0; {eval(z); desired_k = z; form.desired_k.value = desired_k;}

z = 6.25; {eval(z); t_inner = z; form.t_inner.value = t_inner;}
z = 21; {eval(z); t_outer = z; form.t_outer.value = t_outer;}
z = 48.8085; {eval(z); t_height = z; form.t_height.value = t_height;}
form.TT.checked = true; form.TG.checked = false;
add_toroid();
z = 0; {eval(z); d_inner = z; form.d_inner.value = d_inner;}
z = 8.25; {eval(z); d_outer = z; form.d_outer.value = d_outer;}
z = 48.8085; {eval(z); d_height = z; form.d_height.value = d_height;}
form.DT.checked = true; form.DG.checked = false;
add_disc();
z = 120; {eval(z); x_Vin = z; form.x_Vin.value = x_Vin;}
z = 12000; {eval(z); x_Vout = z; form.x_Vout.value = x_Vout;}
z = 60; {eval(z); x_Iout = z; form.x_Iout.value = x_Iout;}
z = 60; {eval(z); x_Hz = z; form.x_Hz.value = x_Hz;}
z = 140; {eval(z); x_Vadjust = z; form.x_Vadjust.value = x_Vadjust;}
z = 0; {eval(z); x_ballast = z; form.x_ballast.value = x_ballast;}
z = 1; {eval(z); rsg_ELS = z; form.rsg_ELS.value = rsg_ELS;}
z = 4; {eval(z); rsg_ELR = z; form.rsg_ELR.value = rsg_ELR;}
z = 1800; {eval(z); rsg_rpm = z; form.rsg_rpm.value = rsg_rpm;}
z = 10.6; {eval(z); rsg_disc_D = z; form.rsg_disc_D.value = rsg_disc_D;}
z = 0.375; {eval(z); rsg_ELR_D = z; form.rsg_ELR_D.value = rsg_ELR_D;}
z = 0.375; {eval(z); rsg_ELS_D = z; form.rsg_ELS_D.value = rsg_ELS_D;}
z = 6; {eval(z); stat_EL = z; form.stat_EL.value = stat_EL;}
z = 1.25; {eval(z); stat_EL_D = z; form.stat_EL_D.value = stat_EL_D;}
z = 0.25; {eval(z); stat_gap = z; form.stat_gap.value = stat_gap;}
if(form.SPE.checked==true){form.SPE.checked=true;form.RGE.checked=false;}
if(form.RGE.checked==true){form.SPE.checked=false;form.RGE.checked=true;}
}`;
