# Angular contribution

This project is a template example of a URCap containing a Web frontend and a Docker backend

## CB3 and URCapX

| | CB3 | URCapX |
| --- | --- | --- |
| Result display | A popup shows live results once every 5 seconds | The sidebar shows results, up to 8 times per second |
| Reading the values | Values must be read quickly in the popup and can be misaligned | A live chart shows the error trend of each axis |
| Program setup | The robot program needs variable declarations and threads added by hand | Only MoveJ waypoints are inserted; the other steps are added automatically |
| End of test | `halt` stops the program immediately | `stopj(2)` decelerates the robot to a smooth stop, then `halt` ends the program |

## Build and Deploy Sample

To build and deploy this sample, use the commands below. A rebuild of the project is required to see any changes made 
to the source code. If you are deploying the URCap to URSim, ensure that you have started the simulator.

### Dependencies

Run this command to install the dependencies of the project.

```shell
npm install
```

### Build

Run this command to build the contribution type.

```shell
npm run build
```

### Installation

Run this command to install the built URCap to the simulator.

```shell
npm run install-urcap
```

Run this command to install the built URCap to the robot.

```shell
npm run install-urcap -- --host <robot_ip_address>
````


## Further help

Get more help from the included SDK documentation.
